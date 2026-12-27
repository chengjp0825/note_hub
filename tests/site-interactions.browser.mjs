import assert from 'node:assert/strict'
import { withQuestionBankBrowser } from './question-bank/browser-fixture.mjs'

async function terminal(page, width) {
  await page.setViewportSize({ width, height: 850 })
  await page.goto('/')
  await page.locator('.home-container.loaded').waitFor()
  const input = page.getByLabel('NoteHub 命令输入')
  const logs = page.locator('.console-body .log-line')
  await logs.first().click()
  assert(await input.evaluate(el => el === document.activeElement))
  async function enter(command) {
    await input.fill(command)
    await input.press('Enter')
    assert.equal(await input.inputValue(), '')
  }
  await enter('help')
  await logs.filter({ hasText: 'AVAILABLE COMMANDS' }).waitFor()
  await enter('missing-command')
  assert.match(await logs.last().textContent(), /missing-command: command not found/)
  await enter('clear')
  assert.equal(await logs.count(), 0)
  await page.getByRole('button', { name: 'join', exact: true }).click()
  await logs.filter({ hasText: 'GitHub 仓库' }).waitFor()
}

async function checkIdle(canvas, stage) {
  const draws = await canvas.evaluate(async el => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    // 让可见性通知生效后再触发一次重绘请求，避免静止布局造成误判。
    await frame()
    await frame()
    const before = el.draws
    window.dispatchEvent(new Event('resize'))
    for (let i = 0; i < 4; i++) await frame()
    return el.draws - before
  })
  assert.equal(draws, 0, stage + '仍在绘制图谱')
}

async function graph(page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  // 布局持续运动，按每帧最小节点半径判断缩放，避免比较随机位置。
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype
    const { clearRect, arc } = proto
    proto.clearRect = function (...args) {
      this.canvas.draws = (this.canvas.draws ?? 0) + 1
      this.canvas.minRadius = Infinity
      return clearRect.apply(this, args)
    }
    proto.arc = function (x, y, r, ...args) {
      this.canvas.minRadius = Math.min(this.canvas.minRadius, r)
      return arc.call(this, x, y, r, ...args)
    }
  })
  await page.goto('/should-know/cloud/personal-cloud-sync.html')
  const canvas = page.locator('.kg-canvas')
  await canvas.evaluate(el => el.scrollIntoView({ block: 'center' }))
  await page.waitForFunction(() => Number.isFinite(document.querySelector('.kg-canvas').minRadius))
  const width = await canvas.evaluate(el => {
    const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
    if (!pixels.some(value => value)) throw new Error('图谱画布为空')
    return el.width
  })
  // 保存原画布引用，路由切换后仍能检查已卸载的实例。
  const original = await canvas.elementHandle()
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  assert(await original.evaluate(el => el.getBoundingClientRect().top > innerHeight))
  await checkIdle(original, '离屏后')
  const before = await original.evaluate(el => el.draws)
  await original.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForFunction(({ el, before }) => el.draws > before, { el: original, before })
  const color = await canvas.evaluate(el => el.getContext('2d').fillStyle)
  await page.locator('.VPSwitchAppearance:visible').click()
  await page.waitForFunction(old => document.documentElement.classList.contains('dark') &&
    document.querySelector('.kg-canvas').getContext('2d').fillStyle !== old, color)
  const radius = await canvas.evaluate(el => el.minRadius)
  await canvas.hover({ position: { x: 30, y: 30 } })
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(r => document.querySelector('.kg-canvas').minRadius > r * 1.1, radius)
  const { x, y } = await canvas.boundingBox()
  await page.mouse.down()
  await page.mouse.move(x + 90, y + 60)
  assert.equal(await canvas.evaluate(el => getComputedStyle(el).cursor), 'grabbing')
  await page.mouse.up()
  assert.notEqual(await canvas.evaluate(el => getComputedStyle(el).cursor), 'grabbing')
  await page.setViewportSize({ width: 390, height: 800 })
  await page.waitForFunction(old => {
    const el = document.querySelector('.kg-canvas')
    return el.width < old && el.width === el.clientWidth && Number.isFinite(el.minRadius)
  }, width)
  const links = page.getByRole('navigation', { name: '知识图谱文章链接' }).getByRole('link')
  await links.first().focus()
  await page.keyboard.press('Tab')
  const next = links.nth(1)
  assert(await next.evaluate(el => document.activeElement === el))
  const target = await next.evaluate(el => el.href)
  assert.notEqual(target, page.url())
  await page.keyboard.press('Enter')
  await page.waitForURL(target)
  await page.locator('.vp-doc h1').first().waitFor()
  await original.waitForElementState('hidden')
  assert(await original.evaluate(el => !el.isConnected))
  await checkIdle(original, '路由切换后')
  await original.dispose()
}

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const baseURL = new URL(bank).origin
  const page = await browser.newPage({ baseURL, colorScheme: 'light', serviceWorkers: 'block' })
  page.on('pageerror', error => errors.push(error))
  await page.context().route('**/*', route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort())
  await terminal(page, 1440)
  await terminal(page, 561)
  // 560px 及以下只显示移动入口，快捷按钮仍可更新隐藏的终端记录。
  await page.setViewportSize({ width: 390, height: 800 })
  assert(await page.getByLabel('NoteHub 命令输入').isHidden())
  await page.locator('.mobile-links a').first().waitFor()
  await page.getByRole('button', { name: 'help', exact: true }).click()
  await page.getByText('AVAILABLE COMMANDS:', { exact: true }).waitFor({ state: 'attached' })
  await graph(page)
})
console.log('PASS 首页终端、图谱交互、离屏暂停、视口恢复与路由卸载')
