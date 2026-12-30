import assert from 'node:assert/strict'
import { filterQuestions } from '../../docs/.vitepress/lib/question-bank-client.ts'
import { scaledIndex } from './scale-fixture.ts'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

// 只在隔离页面替换索引响应，实际的 Vue、Worker、结构化复制和渲染路径保持不变。
await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const { origin } = new URL(bank)
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => errors.push(error))
  let body
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (/\/chunks\/index\.[\w-]+\.js$/.test(url.pathname)) {
      return route.fulfill({ contentType: 'text/javascript', body })
    }
    return route.continue()
  })
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options)
        if (!String(url).includes('question-search')) return
        this.addEventListener('message', ({ data }) => {
          if (data.type === 'ready') window.readyMs = performance.now() - this.initTime
          if (data.type === 'results') {
            window.searchMs = performance.now() - this.searchTime
            window.hits = data.ids
          }
        })
      }

      postMessage(data, ...args) {
        if (data.type === 'init') this.initTime = performance.now()
        if (data.type === 'search') this.searchTime = performance.now()
        super.postMessage(data, ...args)
      }
    }
  })
  const median = samples => +samples.sort((a, b) => a - b)[1].toFixed(1)
  console.log('Chrome 同一标签页重新加载三次取中位数（ms），从 postMessage 到回复，包含消息复制，不含索引下载、防抖与渲染。')
  for (const scale of [1, 10, 100]) {
    const payload = scaledIndex(scale)
    body = 'export default JSON.parse(' + JSON.stringify(JSON.stringify(payload)) + ')'
    const expected = filterQuestions(payload.questions, { query: '电源' }).map(row => row.id).sort()
    assert.ok(expected.length && expected.length < payload.questions.length)
    const init = []
    const search = []
    for (let i = 0; i < 3; i++) {
      await page.goto(bank)
      await page.waitForFunction(() => Number.isFinite(window.readyMs))
      const count = page.locator('.count b')
      assert.match(await count.innerText(), new RegExp('共 ' + payload.questions.length + ' 题'))
      await page.locator('.tools input').first().fill('电源')
      await page.waitForFunction(() => Array.isArray(window.hits))
      const sample = await page.evaluate(() => ({ init: window.readyMs, search: window.searchMs, ids: window.hits }))
      assert.deepEqual(sample.ids.sort(), expected)
      assert.ok(Number.isFinite(sample.search))
      await count.filter({ hasText: '共 ' + expected.length + ' 题' }).waitFor()
      assert.equal(await page.locator('.list .card').count(), Math.min(12, expected.length))
      init.push(sample.init)
      search.push(sample.search)
    }
    console.log({ count: payload.questions.length, hits: expected.length, readyMs: median(init), searchMs: median(search) })
  }
})
