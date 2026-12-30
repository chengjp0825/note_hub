import assert from 'node:assert/strict'
import test from 'node:test'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

const isIndex = url => /\/assets\/chunks\/index\.[^/]+\.js$/.test(url.pathname)
const isRenderer = url => /\/QuestionAnswer\.[^/]+\.js$/.test(url.pathname)
const isDetails = url => /\/details-[^/]+\.json$/.test(url.pathname)
const isAnswer = url => isRenderer(url) || isDetails(url)

// 先确认页面自己请求了索引，再读取已加载的模块，避免测试触发首次下载。
async function readIndex(page, requests) {
  const url = requests.find(isIndex)
  assert.ok(url, '未观察到题库索引请求')
  return page.evaluate(async url => (await import(url)).default, url.href)
}

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const origin = new URL(bank).origin
  function scenario(name, run) {
    return test(name, async () => {
      const page = await browser.newPage({ serviceWorkers: 'block' })
      try {
        page.setDefaultTimeout(8000)
        page.on('pageerror', error => errors.push(error))
        const requests = []
        page.on('request', request => requests.push(new URL(request.url())))
        await page.route('**/*', route => new URL(route.request().url()).origin === origin
          ? route.continue() : route.abort())
        await run(page, requests)
      } finally {
        await page.close()
      }
    })
  }

  await scenario('公司页仅在进入练习后加载题库索引', async (page, requests) => {
    await page.goto(bank + 'companies.html', { waitUntil: 'networkidle' })
    // 公司卡片已由 SSR 输出，等 Vue 完成水合后再验证站内导航。
    await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
    const documentBefore = await page.evaluateHandle(() => document)
    const entry = page.locator('.career-company-card .career-action').last()
    await entry.waitFor()
    const totals = await page.locator('.career-stats strong').allTextContents()
    const companies = await page.locator('.career-card-top b').allTextContents()
    const beforePractice = requests.length

    await entry.click()
    await page.locator('.list .card').first().waitFor()
    assert.ok(await documentBefore.evaluate(previous => previous === document), '公司入口应使用 SPA 导航')
    const { stats, questions } = await readIndex(page, requests)
    const interviews = questions.filter(q => q.sources.length > 0)
    assert.deepEqual(totals.map(Number), [
      stats.companies.length, new Set(interviews.flatMap(q => q.roles)).size, interviews.length
    ])
    assert.deepEqual(companies, stats.companies.map(({ name, count }) => `${name} · ${count} 道题`))
    const { name, count } = stats.companies.at(-1)
    const url = new URL(page.url())
    assert.equal(url.origin + url.pathname, bank)
    assert.equal(url.searchParams.get('company'), name)
    assert.equal(url.hash, '#filters-company')
    assert.equal(await page.locator('#filters-company button[aria-pressed=true]').innerText(), name)
    const filtered = questions.filter(row => row.companies.includes(name))
    assert.equal(filtered.length, count)
    const titles = await page.locator('.list .card strong').allTextContents()
    assert.ok(titles.length)
    assert.deepEqual(titles, filtered.slice(0, titles.length).map(row => row.question))
    assert.deepEqual(requests.slice(0, beforePractice).filter(url =>
      isIndex(url) || isAnswer(url)), [], '公司页提前请求了题库资源')
    assert.ok(requests.slice(beforePractice).some(isIndex), '进入练习后未请求索引')
    assert.deepEqual(requests.slice(beforePractice).filter(isAnswer), [], '进入公司题目列表时提前请求了答案资源')
  })

  await scenario('按已收录的来源类别核对列表和抽屉，查看依据无需加载答案', async (page, requests) => {
    await page.goto(bank)
    await page.locator('.list .card').first().waitFor()
    const { questions } = await readIndex(page, requests)
    const samples = new Map()
    questions.forEach((q, index) => {
      const origin = q.origin ?? 'interview'
      if (!samples.has(origin)) samples.set(origin, { q, index })
    })
    assert.ok(samples.has('interview'))
    for (const [origin, { q, index }] of samples) {
      await page.goto(bank + '?pageSize=100&page=' + (Math.floor(index / 100) + 1))
      const card = page.locator('#qb-card-' + q.id)
      await card.waitFor()
      const fields = await card.locator('.meta-text').allTextContents()
      await card.click()
      const source = page.locator('.source-section')
      const summary = source.locator('summary')
      await summary.click()
      if (origin === 'interview') {
        assert.ok(fields.includes(q.companies.join('、')))
        assert.equal(await summary.innerText(), `面试来源 · ${q.sources.length} 条`)
        assert.equal(await source.locator('.source-card').count(), q.sources.length)
      } else {
        const label = { foundation: '岗位基础题', scenario: '工程场景题' }[origin]
        assert.ok(label && fields.includes(label))
        assert.equal(await summary.innerText(), label + ' · 编题依据')
        assert.equal(await source.locator('.source-notice').textContent(), q.basis)
        assert.equal(await source.locator('.source-card').count(), 0)
      }
    }
    assert.deepEqual(requests.filter(isAnswer), [])
  })

  await scenario('可直接核对个人面经和历史记录的类型、原问、公司及出处', async (page, requests) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(bank)
    await page.locator('.list .card').first().waitFor()
    const { questions } = await readIndex(page, requests)
    const shared = questions.find(q => q.id === 'sipi-trace-impedance-factors')
    assert.deepEqual(shared.sources.map(s => s.company).sort(), ['京东物流', '英伟达'].sort())
    assert.ok(shared.sources.every(s => s.sourceType === '个人面经'))
    // 历史档案补证后可退出旧类别，仍须逐类抽验剩余记录。
    const samples = new Map([['个人面经', shared]])
    for (const q of questions) {
      for (const { sourceType } of q.sources) {
        if (!samples.has(sourceType)) samples.set(sourceType, q)
      }
    }
    for (const q of new Set(samples.values())) {
      await page.goto(bank + '?question=' + q.id)
      await page.locator('.source-section summary').click()
      const cards = page.locator('.source-card')
      assert.equal(await cards.count(), q.sources.length)
      for (const [i, source] of q.sources.entries()) {
        const card = cards.nth(i)
        assert.ok((await card.locator('header strong').innerText()).includes(source.company))
        assert.equal(await card.locator('blockquote').textContent(), source.rawQuestion)
        assert.ok((await card.locator('footer').innerText()).includes(source.sourceType))
        const link = card.locator('footer a')
        if (source.url) assert.equal(await link.getAttribute('href'), source.url)
        else assert.equal(await link.count(), 0)
      }
      assert.ok(await page.locator('.drawer-body').evaluate(el => el.scrollWidth <= el.clientWidth))
    }
    assert.deepEqual(requests.filter(isAnswer), [])
  })

  await scenario('查看参考回答时才加载渲染组件和答案数据', async (page, requests) => {
    await page.goto(bank)
    const card = page.locator('.list .card').first()
    await card.waitFor()
    const { questions, contentVersion } = await readIndex(page, requests)
    assert.equal(await card.locator('strong').textContent(), questions[0].question)
    assert.deepEqual(requests.filter(isAnswer), [], '列表提前请求了答案资源')

    await card.click()
    const show = page.getByRole('button', { name: '查看参考回答' })
    await show.waitFor()
    assert.equal(await page.locator('#question-drawer-title').textContent(), questions[0].question)
    const panel = page.locator('#question-answer-panel')
    const renderer = Promise.withResolvers()
    const shard = Promise.withResolvers()
    // 同类请求共用一个放行信号，重试或重复请求不会覆盖先前的等待者。
    await page.route(url => url.origin === origin && isAnswer(url), async route => {
      const gate = isRenderer(new URL(route.request().url())) ? renderer : shard
      await gate.promise
      await route.continue()
    })
    const beforeShow = requests.length
    try {
      assert.deepEqual(requests.filter(isAnswer), [], '抽屉提前请求了答案资源')
      const [, detailRequest] = await Promise.all([
        page.waitForRequest(req => isRenderer(new URL(req.url()))),
        page.waitForRequest(req => isDetails(new URL(req.url()))),
        show.click()
      ])
      const finished = page.waitForEvent('requestfinished', req => req === detailRequest)
      shard.resolve()
      await finished
      // 让浏览器处理已返回的分片并完成一次绘制，渲染器仍在等待。
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.locator('.answer-loading').getByText('正在加载答案…').waitFor()
      assert.equal(await panel.count(), 0)
      assert.equal(await page.locator('.practice-actions').count(), 0)
      assert.ok(await page.locator('.recall-section').evaluate(el => el === document.activeElement))
      await page.keyboard.press('Tab')
      assert.ok(await page.locator('[role=dialog]').evaluate(el => el.contains(document.activeElement)))
    } finally {
      shard.resolve()
      renderer.resolve()
    }
    await panel.waitFor()
    assert.ok((await panel.innerText()).trim())
    const afterShow = requests.slice(beforeShow)
    const rating = page.locator('.practice-actions button.rating-mastered')
    await rating.click()
    await page.locator('.practice-actions button.rating-mastered[aria-pressed=true]').waitFor()
    assert.ok(afterShow.some(isRenderer), '未请求回答渲染组件')
    assert.ok(afterShow.some(isDetails), '未请求答案数据')
    const part = String(questions[0].shard).padStart(2, '0')
    for (const url of afterShow.filter(isDetails)) {
      assert.equal(url.pathname, `/generated/question-bank/details-${part}.json`)
      assert.deepEqual(url.searchParams.getAll('v'), [contentVersion])
    }
  })

  await scenario('分片加载失败时可以留在回答区用键盘重试', async page => {
    await page.route(isDetails, route => route.fulfill({ status: 503, body: 'unavailable' }), { times: 1 })
    await page.goto(bank)
    await page.locator('.list .card').first().click()
    await page.getByRole('button', { name: '查看参考回答' }).press('Enter')
    const retry = page.getByRole('button', { name: '重新加载答案' })
    await retry.waitFor()
    await page.keyboard.press('Tab')
    assert.ok(await retry.evaluate(el => el === document.activeElement))
    await page.keyboard.press('Enter')
    await page.locator('#question-answer-panel').waitFor()
    assert.ok(await page.locator('.recall-section').evaluate(el => el === document.activeElement))
  })

  await scenario('答案脚本过期时提示刷新，保留题目并恢复视角切换', async (page, requests) => {
    await page.goto(bank)
    await page.locator('.list .card').first().waitFor()
    const { questions } = await readIndex(page, requests)
    const row = questions.find(question => question.answerViews.length > 1)
    assert.ok(row, '需要至少一道可切换回答视角的题目')
    const target = bank + '?question=' + encodeURIComponent(row.id)
    const show = page.getByRole('button', { name: '查看参考回答' })
    const panel = page.locator('#question-answer-panel')
    await page.route(isRenderer, route => route.fulfill({ status: 404, body: 'gone' }))
    await page.goto(target)
    await show.waitFor()
    assert.deepEqual(requests.filter(isAnswer), [], '深链打开时不应加载答案组件或分片')
    await show.click()
    const refresh = page.getByRole('button', { name: '刷新题库' })
    await refresh.waitFor()
    assert.match(await page.locator('.answer-error').innerText(), /组件加载失败/)
    assert.equal(await panel.count(), 0)
    assert.equal(await page.locator('.practice-actions').count(), 0)
    await page.unroute(isRenderer)
    await refresh.click()
    await show.waitFor()
    assert.equal(page.url(), target)
    assert.equal(await page.locator('#question-drawer-title').innerText(), row.question)
    await show.click()
    await panel.waitFor()
    const tabs = page.getByRole('tab')
    await tabs.first().press('ArrowRight')
    await page.locator('#question-answer-tab-' + row.answerViews[1] + '[aria-selected=true]').waitFor()
    assert.equal(await panel.getAttribute('aria-labelledby'), 'question-answer-tab-' + row.answerViews[1])
    assert.ok((await panel.innerText()).trim())
    await page.locator('.practice-actions').waitFor()
  })
})
