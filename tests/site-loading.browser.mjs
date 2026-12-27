import assert from 'node:assert/strict'
import { withQuestionBankBrowser } from './question-bank/browser-fixture.mjs'

const searchBox = /\/VPLocalSearchBox\.[\w-]+\.js$/
const searchIndex = /\/@localSearchIndexroot\.[\w-]+\.js$/
const zoom = /\/medium-zoom\.esm\.[\w-]+\.js$/
const diagram = /\/(?:Mermaid|mermaid\.core)\.[\w-]+\.js$/
const practice = /\/chunks\/(?:index|question-bank-data|QuestionAnswer)\.[\w-]+\.js$|\/details-\d+\.json$/

async function checkTabletNav(page, width) {
  await page.setViewportSize({ width, height: 850 })
  await page.evaluate(async () => {
    await document.fonts.ready
    const controls = document.querySelectorAll(
      '.VPNavBarTitle .title, #local-search button, .VPNavBarMenuLink, .VPNavBarExtra .button'
    )
    if (controls.length < 4) throw new Error('未找到完整的平板导航')
    let right = 0
    for (const control of controls) {
      const rect = control.getBoundingClientRect()
      if (!rect.width || rect.left < right - 1 || rect.right > innerWidth) {
        throw new Error(innerWidth + 'px 导航项重叠或超出视口 ' + control.className)
      }
      right = rect.right
    }
  })
}

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const baseURL = new URL(bank).origin
  const page = await browser.newPage({ baseURL, serviceWorkers: 'block' })
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => errors.push(error))
  page.on('console', msg => {
    if (/hydrat.*mismatch/i.test(msg.text())) errors.push(new Error(msg.text()))
  })
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort())
  const requests = []
  page.on('request', request => requests.push(new URL(request.url()).pathname))
  const matching = (...patterns) => requests.filter(path => patterns.some(pattern => pattern.test(path)))

  for (const path of ['/should-know/', '/']) {
    requests.length = 0
    await page.goto(path, { waitUntil: 'networkidle' })
    await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
    assert.deepEqual(matching(searchBox, searchIndex, zoom, diagram, practice), [], path + ' 提前加载可选资源')
    await checkTabletNav(page, path === '/' ? 768 : 960)
  }

  const documentBefore = await page.evaluateHandle(() => document)
  const logo = page.locator('#app .hero-logo-inline')
  const overlay = page.locator('.medium-zoom-overlay')
  // 缩放中按 Escape 会被库忽略，必须等本次打开动画结束。
  await logo.evaluate(el => {
    el.opens = 0
    el.addEventListener('medium-zoom:opened', () => el.opens++)
  })
  for (let i = 0; i < 2; i++) {
    await logo.click()
    await overlay.waitFor()
    await page.locator('body.medium-zoom--opened .medium-zoom-image--opened').waitFor()
    await page.waitForFunction(n => document.querySelector('#app .hero-logo-inline').opens === n, i + 1)
    await page.keyboard.press('Escape')
    await overlay.waitFor({ state: 'detached' })
  }
  assert.equal(matching(zoom).length, 1)
  assert.deepEqual(matching(searchBox, searchIndex, diagram, practice), [])
  console.log('PASS 首页和文章无多余请求，首次点击缩放、关闭和再次打开')

  const input = page.locator('#localsearch-input')
  await page.locator('#local-search button').click()
  await input.waitFor()
  await input.fill('AC 耦合')
  const result = page.locator('#localsearch-list .result[href*="/si-pi/ac-coupling"]').first()
  await result.waitFor()
  assert.equal(matching(searchBox).length, 1)
  assert.equal(matching(searchIndex).length, 1)
  await result.click()
  await page.waitForURL(/\/should-know\/si-pi\/ac-coupling\.html/)
  await page.locator('.mermaid svg .edgePaths path').first().waitFor()
  await checkTabletNav(page, 1024)
  assert.ok(matching(diagram).length >= 2)
  assert.ok(await page.evaluate(previous => previous === document, documentBefore))
  await page.keyboard.press('Control+k')
  await input.waitFor()
  await page.keyboard.press('Escape')
  await input.waitFor({ state: 'hidden' })
  assert.equal(matching(searchBox, searchIndex).length, 2)
  assert.deepEqual(matching(practice), [])
  console.log('PASS 搜索按需加载、结果站内跳转、图表绘制和 Ctrl+K 复用')

  // 切页时原图已经卸载，放大中的克隆图和遮罩也应随动画结束移除。
  await page.goto('/')
  await page.locator('.home-container.loaded').waitFor()
  const home = await page.evaluateHandle(() => document)
  await page.addStyleTag({ content: '.medium-zoom-image--opened { transition-duration: 750ms !important }' })
  await logo.evaluate(el => el.addEventListener('medium-zoom:open', () => {
    document.querySelector('.mod-card[href="/should-know/"]').click()
  }, { once: true }))
  await logo.click()
  await overlay.waitFor()
  await page.waitForURL('**/should-know/')
  assert.ok(await page.evaluate(previous => previous === document, home))
  await overlay.waitFor({ state: 'detached', timeout: 5000 })
  assert.equal(await page.locator('.medium-zoom-image--opened, body.medium-zoom--opened').count(), 0)
  console.log('PASS 图片放大中切页不残留遮罩')
})
