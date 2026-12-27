import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, resolve, sep } from 'node:path'

// Chrome 的配置目录和套接字都要留在子树内，路径过长会超过 Unix 套接字限制。
process.env.TMPDIR = resolve('.notehub-build')
await mkdir(process.env.TMPDIR, { recursive: true })
const { chromium } = createRequire(resolve(process.env.NOTEHUB_BROWSER_TOOLS || '.notehub-build/tools', 'package.json'))('playwright-core')
const root = resolve(process.env.NOTEHUB_DIST || 'docs/.vitepress/dist')
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
}
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''))
  if (!file.startsWith(root + sep)) return res.writeHead(403).end()
  try {
    const data = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(data)
  } catch (error) {
    if (error.code === 'ENOENT') return res.writeHead(404).end()
    console.error(error)
    res.writeHead(500).end()
  }
})

let browser
const errors = []
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const bank = `http://127.0.0.1:${server.address().port}/question-bank/`
  browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 650 } })
  page.on('pageerror', error => errors.push(error))
  page.setDefaultTimeout(8000)
  const cards = page.locator('.list .card')
  const drawer = page.locator('#question-drawer-title')
  const deep = { role: 'hardware', pageSize: '5', page: '2' }
  const link = params => bank + '?' + new URLSearchParams({ source: '导航 + 测试', ...params })
  function checkUrl(params) {
    const actual = new URL(page.url())
    assert.equal(actual.origin + actual.pathname, bank)
    assert.deepEqual([...actual.searchParams].sort(), [...new URL(link(params)).searchParams].sort())
  }
  async function checkList(rows, params) {
    await drawer.waitFor({ state: 'hidden' })
    await page.waitForFunction(expected => {
      const titles = [...document.querySelectorAll('.list .card strong')].map(el => el.textContent)
      return titles.length === expected.length && expected.every((title, i) => titles[i] === title)
    }, rows.map(row => row.question))
    assert.match(await page.locator('.pagination span').innerText(), new RegExp(`^第 ${params.page || 1} /`))
    checkUrl(params)
  }
  async function checkDrawer(row, params) {
    await drawer.waitFor()
    assert.equal(await drawer.textContent(), row.question)
    checkUrl({ ...params, question: row.id })
  }

  await page.goto(link(deep))
  await cards.first().waitFor()
  // 复用浏览器实际加载的生产索引，独立复制的 dist 也能运行。
  const { questions, aliases } = await page.evaluate(async () => {
    const chunk = performance.getEntriesByType('resource').find(entry =>
      /\/assets\/chunks\/index\.[^/]+\.js$/.test(entry.name))
    if (!chunk) throw new Error('未找到题库索引分块')
    return (await import(chunk.name)).default
  })
  const hardware = questions.filter(row => row.roles.includes('hardware'))
  const second = hardware.slice(5, 10)
  assert.ok(second.length >= 3, '需要第二页至少三道硬件题')
  await checkList(second, deep)
  await page.locator('#filters-role button[aria-pressed=true]').getByText('硬件工程师').waitFor()
  const card = cards.nth(1)
  await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const top = await page.evaluate(() => scrollY)
  assert.ok(top > 100, '列表应滚离页首')
  await card.click()
  await checkDrawer(second[1], deep)
  await page.getByRole('button', { name: '下一题', exact: true }).first().click()
  await checkDrawer(second[2], deep)
  // 抽屉锁住了用户滚动，主动移开背景才能区分位置恢复和原地不动。
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  assert.equal(await page.evaluate(() => scrollY), 0)
  await page.goBack()
  await checkList(second, deep)
  await page.waitForFunction(y => Math.abs(scrollY - y) <= 1, top)
  await page.goForward()
  await checkDrawer(second[2], deep)
  await page.keyboard.press('Escape')
  await checkList(second, deep)
  console.log('PASS 筛选分页、切题、后退、滚动恢复和前进')

  await page.locator('.page-size input').fill('3')
  await checkList(hardware.slice(0, 3), { role: 'hardware', pageSize: '3' })
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await checkList(hardware.slice(3, 6), { role: 'hardware', pageSize: '3', page: '2' })
  await page.locator('#filters-role').getByText('全部', { exact: true }).click()
  await checkList(questions.slice(0, 3), { pageSize: '3' })
  console.log('PASS 修改页大小和岗位均重置页码')

  const size = page.locator('#question-page-size')
  for (const [input, expected] of [['12', 12], ['0', 12], ['', 12], ['100', 100], ['101', 100], ['5', 5], ['', 12]]) {
    await size.fill(input)
    await size.blur()
    assert.equal(await size.inputValue(), String(expected), `输入 ${JSON.stringify(input)} 后的每页数量`)
    const pages = Math.ceil(questions.length / expected)
    await page.locator('.count b').getByText(`共 ${questions.length} 题 · 第 1 / ${pages} 页`, { exact: true }).waitFor()
    checkUrl(expected === 12 ? {} : { pageSize: String(expected) })
    if (expected <= 12) assert.equal(await cards.count(), Math.min(expected, questions.length))
  }
  console.log('PASS 每页数量清空、越界和正常输入后与分页和地址一致')

  const alias = Object.keys(aliases).find(key => questions.some(row => row.id === aliases[key] && key !== row.id))
  assert.ok(alias, '需要有效的历史题目别名')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(link({ ...deep, question: alias }))
  await checkDrawer(questions.find(row => row.id === aliases[alias]), deep)
  await page.keyboard.press('Escape')
  await checkList(second, deep)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('PASS 移动端别名规范化、直接进入后关闭和未知参数保留')

  // 使用独立页面，检查阅读文章时未加载完整题库或答案分片。
  const reader = await browser.newPage()
  reader.setDefaultTimeout(8000)
  reader.on('pageerror', error => errors.push(error))
  const origin = new URL(bank).origin
  const requests = []
  reader.on('request', request => requests.push(request.url()))
  await reader.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort())
  const practice = reader.getByRole('navigation', { name: '关联练习' })
  const reading = reader.getByRole('navigation', { name: '关联阅读' })
  const title = reader.locator('#question-drawer-title')
  for (const [bus, count, width] of [['spi', 2, 1280], ['i2c', 1, 390]]) {
    const article = `${origin}/protocols/hardware/${bus}.html`
    await reader.setViewportSize({ width, height: 844 })
    requests.length = 0
    await reader.goto(article)
    await practice.waitFor()
    assert.ok(!requests.some(url => /\/assets\/chunks\/index\.[^/]+\.js$/.test(url)))
    assert.equal(await practice.getByRole('link').count(), count)
    for (let i = 0; i < count; i++) {
      const entry = practice.getByRole('link').nth(i)
      const href = new URL(await entry.getAttribute('href'), article)
      const row = questions.find(q => q.id === href.searchParams.get('question'))
      assert.ok(row && row.question.toLowerCase().includes(bus))
      assert.equal(href.href, bank + '?question=' + row.id)
      assert.ok((await entry.innerText()).includes(row.question))
      await entry.click()
      await title.waitFor()
      assert.equal(await title.innerText(), row.question)
      assert.equal(reader.url(), href.href)
      const back = reading.getByRole('link')
      assert.equal(new URL(await back.getAttribute('href'), bank).href, article)
      await back.click()
      await practice.waitFor()
      assert.equal(reader.url(), article)
      assert.equal(await reader.evaluate(() => document.body.style.overflow), '')
      await reader.goBack()
      await title.waitFor()
      assert.equal(await title.innerText(), row.question)
      await reader.goBack()
      await practice.waitFor()
      assert.equal(reader.url(), article)
    }
    assert.ok(!requests.some(url => /\/generated\/question-bank\/details-/.test(url)))
  }
  await reader.goto(bank + '?question=' + hardware[0].id)
  await title.waitFor()
  assert.equal(await reading.count(), 0)
  console.log('PASS SPI、I²C 文档与题库双向导航、历史恢复和按需加载')

  // 列表打开的抽屉有独立历史记录。关联阅读返回后关闭，后退一次应离开列表。
  const previous = reader.url()
  const listUrl = bank + '?cluster=spi-protocol'
  const spi = questions.find(row => row.cluster === 'spi-protocol')
  await reader.goto(listUrl)
  await reader.locator('.list .card').filter({ hasText: spi.question }).click()
  await reading.getByRole('link').click()
  await practice.waitFor()
  await reader.goBack()
  await title.waitFor()
  assert.equal(await title.innerText(), spi.question)
  await reader.keyboard.press('Escape')
  await title.waitFor({ state: 'hidden' })
  assert.equal(reader.url(), listUrl)
  await reader.goBack()
  assert.equal(reader.url(), previous, '关闭抽屉后不应多出一条重复的列表记录')
  console.log('PASS 列表进入关联阅读后返回关闭，后退一次离开列表')
} finally {
  try {
    await browser?.close()
  } finally {
    await new Promise(resolve => server.close(resolve))
    if (errors.length) throw new AggregateError(errors, '题库页面发生未捕获异常')
  }
}
