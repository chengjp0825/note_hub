import assert from 'node:assert/strict'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

const key = 'question-bank-ratings'

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 650 } })
  context.setDefaultTimeout(9000)
  const origin = new URL(bank).origin
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort())
  context.on('page', p => p.on('pageerror', error => errors.push(error)))
  const page = await context.newPage()
  const title = page.locator('#question-drawer-title')
  const next = page.locator('.drawer-bar [aria-label="下一题"]')
  const resume = page.locator('#qb-resume')
  const checkPrimary = async (id, label) => {
    const primary = page.locator('.count-actions .is-primary')
    await primary.filter({ hasText: label }).waitFor()
    assert.equal(await primary.count(), 1)
    assert.equal(await primary.getAttribute('id'), id)
    assert.ok(await primary.isEnabled())
    assert.equal(await page.locator('.count-actions button').first().getAttribute('id'), id)
  }
  const show = page.locator('.recall-prompt .primary')
  const mastered = page.locator('.practice-actions .rating-mastered')
  const focus = selector => page.locator(selector + ':focus').waitFor()
  const params = { role: 'fpga', page: '2', pageSize: '5', source: 'continue' }
  const checkStep = async (row, step) => {
    await title.filter({ hasText: row.question }).waitFor()
    assert.equal(await title.innerText(), row.question)
    assert.equal(await page.locator('.drawer-bar p').innerText(), step + ' / 3 · 顺序练习')
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), { ...params, question: row.id })
  }
  try {
    await page.goto(bank + '?' + new URLSearchParams(params))
    await resume.filter({ hasText: '顺序练习' }).waitFor()
    await checkPrimary('qb-resume', '顺序练习')
    const questions = await page.evaluate(async () => {
      const chunk = performance.getEntriesByType('resource').find(e => /\/assets\/chunks\/index\.[^/]+\.js$/.test(e.name))
      return (await import(chunk.name)).default.questions
    })
    const fpga = questions.filter(q => q.roles.includes('fpga'))
    const multi = fpga.slice(0, 5).find(q => q.answerViews.length > 1)
    assert.ok(multi, '第一页需要多视角样本，展开后验证长答案布局')
    const queue = [multi, fpga[5], fpga.at(-1)]
    // 首、次、末页各留一道题，入口在第二页。全库与当前筛选共用评分。
    const ratings = Object.fromEntries(fpga.filter(q => !queue.includes(q)).map(q => [q.id, 'mastered']))
    await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [key, ratings])
    await page.reload()
    await resume.filter({ hasText: '继续练习' }).waitFor()
    await checkPrimary('qb-resume', '继续练习')
    assert.equal(await page.locator('.scope-total').innerText(), '本组已练 ' + (fpga.length - 3) + ' / ' + fpga.length)
    await resume.click()
    await checkStep(queue[0], 1)
    await focus('#question-drawer-title')
    await page.keyboard.press('Tab')
    await focus('.recall-prompt .primary')
    await page.keyboard.press('Enter')
    await mastered.waitFor()
    await page.keyboard.press('Tab')
    await focus('.tabs [role=tab]')
    const selected = page.locator('.tabs [aria-selected=true]')
    const originalTab = await selected.innerText()
    await page.keyboard.press('ArrowRight')
    await focus('.tabs [aria-selected=true]')
    assert.notEqual(await selected.innerText(), originalTab)
    await checkStep(queue[0], 1)
    await page.keyboard.press('ArrowLeft')
    assert.equal(await selected.innerText(), originalTab)
    // 长答案可以继续滚动阅读，评分和下一题同时可见。
    assert.ok(await page.evaluate(() => {
      const bar = document.querySelector('.practice-actions').getBoundingClientRect()
      const text = document.querySelector('#question-answer-panel').getBoundingClientRect()
      return text.bottom > bar.top && Math.abs(innerHeight - bar.bottom) <= 1 && bar.top > 0 &&
        [...document.querySelectorAll('.practice-actions button')].every(b => {
          const rect = b.getBoundingClientRect()
          return rect.top >= bar.top && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth
        })
    }))
    await page.locator('.drawer-body').evaluate(el => { el.scrollTop = el.scrollHeight })
    assert.ok(await page.evaluate(() => document.querySelector('#question-answer-panel').getBoundingClientRect().bottom <=
      document.querySelector('.practice-actions').getBoundingClientRect().top))
    await mastered.click()
    await page.locator('.practice-actions .rating-mastered[aria-pressed=true]').waitFor()
    await page.locator('.practice-actions .next').click()
    await checkStep(queue[1], 2)
    assert.equal(await page.locator('.drawer-body').evaluate(el => el.scrollTop), 0)
    console.log('PASS 手机长答案可读至末尾，评分与下一题可见，多视角方向键只切换岗位')

    await page.goBack()
    await title.waitFor({ state: 'hidden' })
    await focus('#qb-resume')
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), params)
    assert.equal(await page.locator('.card strong').first().innerText(), queue[1].question)
    await page.goForward()
    await checkStep(queue[1], 2)
    await page.reload()
    await checkStep(queue[1], 2)
    const other = await context.newPage()
    await other.goto(page.url())
    await other.locator('#question-drawer-title').waitFor()
    assert.doesNotMatch(await other.locator('.drawer-bar p').innerText(), /顺序练习/)
    assert.equal(await other.evaluate(() => history.state?.questionBankRemaining), undefined)
    await other.evaluate(([key, id]) => {
      const ratings = JSON.parse(localStorage.getItem(key))
      ratings[id] = 'mastered'
      localStorage.setItem(key, JSON.stringify(ratings))
    }, [key, queue[2].id])
    await page.locator('.scope-total').filter({ hasText: (fpga.length - 1) + ' / ' + fpga.length }).waitFor()
    await show.click()
    await mastered.click()
    await page.locator('.scope-progress.complete').waitFor()
    await next.click()
    await checkStep(queue[2], 3)
    assert.ok(await next.isDisabled())
    await show.click()
    await page.getByRole('button', { name: '结束练习' }).click()
    await title.waitFor({ state: 'hidden' })
    await focus('#qb-random')
    assert.equal(await resume.count(), 0)
    await checkPrimary('qb-random', '随机练习')
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), params)
    console.log('PASS 跨页续练、刷新与历史恢复、分享链接、跨标签评分和完成后的焦点')

    await page.goForward()
    await checkStep(queue[2], 3)
    await page.evaluate(() => history.replaceState({
      ...history.state, questionBankRemaining: [...history.state.questionBankRemaining, 'missing-question']
    }, ''))
    await page.reload()
    await page.locator('.drawer-bar p').filter({ hasText: '仅查看本题' }).waitFor()
    assert.equal(await page.locator('.drawer-bar .nav-btn:disabled').count(), 2)
    assert.doesNotMatch(await page.locator('.recall-prompt').innerText(), /所有分页/)
    console.log('PASS 历史练习范围失效时不扩大到整个列表')

    // 关闭时入口仍可用，最后一题写入后该按钮才消失。
    await page.goBack()
    await title.waitFor({ state: 'hidden' })
    await other.evaluate(([key, id]) => {
      const ratings = JSON.parse(localStorage.getItem(key))
      delete ratings[id]
      localStorage.setItem(key, JSON.stringify(ratings))
    }, [key, queue[0].id])
    await resume.click()
    await show.click()
    await other.evaluate(key => new Promise((resolve, reject) => {
      navigator.locks.request(key, { signal: AbortSignal.timeout(8000) }, () => new Promise(release => {
        window.releaseWrite = release
        resolve()
      })).catch(reject)
    }), key)
    try {
      await mastered.click()
      await page.locator('.practice-actions').getByText('正在保存评分…').waitFor()
      await page.getByRole('button', { name: '结束练习' }).click()
      await title.waitFor({ state: 'hidden' })
      await focus('#qb-resume')
    } finally {
      await other.evaluate(() => window.releaseWrite())
    }
    await page.locator('.scope-progress.complete').waitFor()
    await focus('#qb-random')
    console.log('PASS 关闭练习后评分才写入，入口消失时焦点仍保留在练习区')

    // 所有题都已评分，另一页改评后优先复习。随机按钮一直保留，不能抢走或丢失焦点。
    await other.evaluate(([key, id]) => {
      const result = JSON.parse(localStorage.getItem(key))
      result[id] = 'review'
      localStorage.setItem(key, JSON.stringify(result))
    }, [key, queue[2].id])
    await checkPrimary('qb-review', '复习薄弱题 1')
    await focus('#qb-random')
    await page.locator('#qb-review').click()
    await title.filter({ hasText: queue[2].question }).waitFor()
    assert.match(await page.locator('.drawer-bar p').innerText(), /薄弱题复习/)
    await show.click()
    await mastered.click()
    await page.locator('.practice-actions .rating-mastered[aria-pressed=true]').waitFor()
    await page.getByRole('button', { name: '结束复习' }).click()
    await title.waitFor({ state: 'hidden' })
    await focus('#qb-random')
    await checkPrimary('qb-random', '随机练习')
    console.log('PASS 顺序、继续、薄弱题复习和全部掌握后的主按钮与焦点')

    await page.goto(bank + '?role=embedded-mcu')
    const cards = page.locator('.list .card')
    await cards.nth(3).waitFor()
    const mcu = questions.filter(q => q.roles.includes('embedded-mcu'))
    const start = mcu.slice(0, (await cards.count()) - 3).findIndex(q => q.answerViews.length === 1)
    assert.ok(start >= 0, '单视角样本后需有三道题可切换')
    const opener = cards.nth(start)
    await opener.click()
    await show.click()
    await page.locator('.tabs button').first().waitFor()
    assert.equal(await page.locator('.tabs button').count(), 1)
    await page.keyboard.press('Tab')
    await focus('.tabs [role=tab]')
    await page.keyboard.press('ArrowRight')
    assert.equal(await title.innerText(), await cards.nth(start + 1).locator('strong').innerText())
    await next.focus()
    for (const index of [2, 3]) {
      await page.keyboard.press('Enter')
      await focus('.drawer-bar [aria-label="下一题"]')
      assert.equal(await title.innerText(), await cards.nth(start + index).locator('strong').innerText())
    }
    await page.keyboard.press('Escape')
    await title.waitFor({ state: 'hidden' })
    assert.ok(await opener.evaluate(el => document.activeElement === el))
    console.log('PASS 单视角左右切题，顶栏连续 Enter 切题，关闭回原卡')
  } finally {
    await context.close()
  }
})
