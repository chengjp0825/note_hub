import assert from 'node:assert/strict'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

const key = 'question-bank-ratings'
const button = (page, rating) => page.locator(`.practice-actions button.rating-${rating}`)
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), key)

async function checkProgress(page, mastered, uncertain, review) {
  const practiced = page.locator('.context-section dt:text-is("已练习") + dd')
  assert.equal(await practiced.textContent(), String(mastered + uncertain + review))
  const label = await page.locator('.progress-bar').getAttribute('aria-label')
  assert.match(label, new RegExp(`^已掌握 ${mastered} 道，还模糊 ${uncertain} 道，需要复习 ${review} 道，`))
}

async function showAnswer(page) {
  await page.getByRole('button', { name: '查看参考回答' }).click()
  await button(page, 'mastered').waitFor()
  const id = new URL(page.url()).searchParams.get('question')
  assert.ok(id)
  return id
}

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  context.setDefaultTimeout(8000)
  try {
    const origin = new URL(bank).origin
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort())
    const pages = await Promise.all([context.newPage(), context.newPage()])
    const [a, b] = pages
    const [first, second] = await Promise.all(pages.map(async (page, i) => {
      page.on('pageerror', error => errors.push(error))
      await page.goto(bank)
      await page.locator('.list .card').nth(i).click()
      return showAnswer(page)
    }))
    assert.notEqual(first, second)

    // 初始化也可能请求同一把锁，等两页都能评分后再阻塞写入。
    await a.evaluate(key => new Promise((resolve, reject) => {
      navigator.locks.request(key, { signal: AbortSignal.timeout(8000) }, () => new Promise(release => {
        window.releaseRatings = release
        resolve()
      })).catch(reject)
    }), key)
    try {
      await Promise.all([button(a, 'mastered').click(), button(b, 'review').click()])
      assert.deepEqual(await saved(a), {}, '持锁期间不得写入评分')
      await a.evaluate(async key => {
        const deadline = performance.now() + 8000
        do {
          const { pending } = await navigator.locks.query()
          const writes = pending.filter(lock => lock.name === key && lock.mode === 'exclusive')
          if (new Set(writes.map(lock => lock.clientId)).size === 2) return
          await new Promise(resolve => setTimeout(resolve, 50))
        } while (performance.now() < deadline)
        throw new Error('未观察到两个标签页同时等待评分写锁')
      }, key)
      for (const page of pages) {
        await page.locator('.practice-actions').getByText('正在保存评分…', { exact: true }).waitFor()
        assert.deepEqual(await saved(page), {})
        assert.equal(await page.locator('.practice-actions [aria-pressed=true]').count(), 0)
        assert.equal(await page.locator('.list .rating-dot').count(), 0)
      }
    } finally {
      await a.evaluate(() => window.releaseRatings())
    }

    for (const page of pages) {
      await page.locator('.list .card').nth(0).locator('.rating-mastered').waitFor({ state: 'attached' })
      await page.locator('.list .card').nth(1).locator('.rating-review').waitFor({ state: 'attached' })
      assert.deepEqual(await saved(page), { [first]: 'mastered', [second]: 'review' })
      await checkProgress(page, 1, 0, 1)
    }
    console.log('PASS 两页评分排队、合并与列表同步')

    await b.getByRole('button', { name: '上一题', exact: true }).first().click()
    assert.equal(await showAnswer(b), first)
    assert.equal(await button(b, 'mastered').getAttribute('aria-pressed'), 'true')
    await button(a, 'uncertain').click()
    await b.locator('.practice-actions .rating-uncertain[aria-pressed=true]').waitFor()
    assert.deepEqual(await saved(b), { [first]: 'uncertain', [second]: 'review' })
    await checkProgress(b, 0, 1, 1)
    // 现有界面没有清除入口，从另一页触发真实的 storage 事件。
    await a.evaluate(() => localStorage.clear())
    await b.locator('.practice-actions [aria-pressed=true]').waitFor({ state: 'detached' })
    await b.waitForFunction(() => !document.querySelector('.list .rating-dot'))
    assert.deepEqual(await saved(b), {})
    await checkProgress(b, 0, 0, 0)
    console.log('PASS 同题更新与清除跨页同步')
  } finally {
    await context.close()
  }
})
