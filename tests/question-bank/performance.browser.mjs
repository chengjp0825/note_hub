import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

// 对固定构建重复运行，绝对耗时随主机负载变化，仅对结果和布局做硬断言。
await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.on('pageerror', error => errors.push(error))
  const assets = []
  page.on('response', response => {
    if (/\/(?:chunks\/index\.|question-bank_index\.md\.).+\.js$/.test(response.url())) assets.push(response)
  })
  // 只观察真实搜索 Worker 的回复，主线程降级也能显示相同题干，不能只检查 DOM。
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options)
        if (!String(url).includes('question-search')) return
        this.addEventListener('message', ({ data }) => {
          if (data.type === 'ready') window.searchReady = true
          if (data.type === 'results') window.searchResult = data
        })
      }
    }
  })
  const ready = page.waitForEvent('worker', { timeout: 8000 })
  await page.goto(bank)
  const worker = await ready
  assert.match(worker.url(), /question-search/)
  await page.waitForFunction(() => window.searchReady, null, { timeout: 8000 })
  await page.locator('.list .card').first().waitFor()
  for (const asset of assets) {
    const body = await asset.body()
    console.log(asset.url().split('/').pop(), { bytes: body.length, gzip: gzipSync(body).length })
  }
  const report = await page.evaluate(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const cards = () => [...document.querySelectorAll('.list .card')]
    const titles = () => cards().map(card => card.querySelector('strong').textContent)
    const input = document.querySelector('.tools input')
    const role = document.querySelectorAll('#filters-role button')[1]
    const all = document.querySelector('#filters-role button')
    const total = () => Number(document.querySelector('.count b').textContent.match(/\d+/)[0])
    const size = total()
    const chunk = performance.getEntriesByType('resource').find(e => /\/assets\/chunks\/index\.[^/]+\.js$/.test(e.name))
    const { questions } = (await import(chunk.name)).default
    const byId = new Map(questions.map(q => [q.id, q]))
    const query = value => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const wait = async (act, done) => {
      const start = performance.now()
      act()
      do {
        await frame()
        if (performance.now() - start > 4000) throw Error('结果未更新 ' + titles().join(' / '))
      } while (!done())
      return performance.now() - start
    }
    let verified = 0
    const measureSearch = async (act, done) => {
      const previous = window.searchResult?.requestId ?? -1
      const duration = await wait(act, () => {
        const result = window.searchResult
        if (!result || result.requestId <= previous || result.ids.length !== total() || !done()) return false
        const rows = cards()
        const limit = Number(document.querySelector('#question-page-size').value)
        return rows.length === Math.min(limit, result.ids.length) &&
          rows.every((el, i) => !el.disabled && el.id === 'qb-card-' + result.ids[i] &&
            el.querySelector('strong').textContent === byId.get(result.ids[i])?.question)
      })
      const result = window.searchResult
      if (!result || result.requestId <= previous || result.ids.length !== total()) {
        throw Error('本次检索缺少对应的 Worker 结果，无法计入性能样本')
      }
      verified++
      return duration
    }
    const stats = times => {
      const sorted = times.slice().sort((a, b) => a - b)
      const mid = Math.floor(sorted.length / 2)
      const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
      return { n: times.length, medianMs: +median.toFixed(1), maxMs: +sorted.at(-1).toFixed(1) }
    }
    const keyword = []
    const filters = []
    await document.fonts.ready
    for (let i = 0; i < 6; i++) {
      for (const term of ['DDR training', 'MIPI']) {
        keyword.push(await measureSearch(() => query(term), () => total() > 0 && total() < size))
        const normalize = text => text.normalize('NFKC').toLowerCase()
        const terms = normalize(term).split(/\s+/)
        for (const id of window.searchResult.ids) {
          const q = byId.get(id)
          const text = normalize([q.question, ...q.roles, ...q.companies, q.topic, ...q.tags, ...q.tagSlugs, ...q.hardware_modules].join(' '))
          if (!terms.every(t => text.includes(t))) throw Error('检索字段不匹配 ' + term + ' ' + id)
        }
      }
    }
    // 跨字段查找另计一次回复。关闭抽屉可能重建 Worker，请求号只在同一实例内递增。
    const target = 'ddr-training-validation-001'
    await measureSearch(() => query('DDR FPGA'), () => total() > 0 && total() < size)
    const mixed = byId.get(target)
    if (!window.searchResult.ids.includes(target) || !/DDR/i.test(mixed.question) ||
        /FPGA/i.test(mixed.question) || !mixed.roles.includes('fpga')) {
      throw Error('跨题干和岗位查找未命中预期的 DDR 题')
    }
    await measureSearch(() => query(''), () => total() === size)
    for (let i = 0; i < 6; i++) {
      filters.push(await measureSearch(() => role.click(), () => total() < size))
      filters.push(await measureSearch(() => all.click(), () => total() === size))
    }
    const pageSize = document.querySelector('#question-page-size')
    const count = Math.min(100, size)
    const resizeMs = await wait(() => {
      pageSize.value = '100'
      pageSize.dispatchEvent(new Event('input', { bubbles: true }))
    }, () => cards().length === count)
    await frame()
    const layout = () => {
      const rows = cards().map(card => card.getBoundingClientRect())
      const list = document.querySelector('.list').getBoundingClientRect()
      return {
        overlaps: rows.filter((row, i) => i && rows[i - 1].bottom > row.top + 1).length,
        clipped: rows.at(-1).bottom > list.bottom + 1,
        overflow: document.documentElement.scrollWidth > innerWidth
      }
    }
    const initial = layout()
    const list = document.querySelector('.list').getBoundingClientRect()
    const start = scrollY + list.top
    const intervals = []
    let last = await frame()
    for (let i = 0; i <= 60; i++) {
      window.scrollTo({ top: start + (list.height - innerHeight) * i / 60, behavior: 'instant' })
      const now = await frame()
      intervals.push(now - last)
      last = now
    }
    return { keyword: stats(keyword), filters: stats(filters), verified, count, resizeMs: Math.round(resizeMs),
      scrollFrames: stats(intervals), initial, afterScroll: layout() }
  })
  console.log(JSON.stringify(report))
  assert.equal(report.verified, 26)
  for (const result of [report.initial, report.afterScroll]) {
    assert.deepEqual(result, { overlaps: 0, clipped: false, overflow: false })
  }
  const last = page.locator('.list .card').last()
  const question = await last.locator('strong').innerText()
  await last.click()
  assert.equal(await page.locator('#question-drawer-title').innerText(), question)
})
