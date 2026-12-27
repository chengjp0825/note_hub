import assert from 'node:assert/strict'
import { withQuestionBankBrowser } from './question-bank/browser-fixture.mjs'

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const { origin } = new URL(bank)
  const page = await browser.newPage({ colorScheme: 'light', serviceWorkers: 'block' })
  page.on('pageerror', error => errors.push(error))
  page.on('console', message => {
    if (/hydrat.*mismatch/i.test(message.text())) errors.push(new Error(message.text()))
  })
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  const article = `${origin}/should-know/si-pi/ac-coupling.html`
  await page.goto(article)

  const chart = page.locator('.mermaid svg').first()
  const edge = chart.locator('.edgePaths path').first()
  async function checkChart() {
    await chart.locator('.node').filter({ hasText: 'AC 耦合电容' }).first().waitFor()
    assert.ok(await edge.evaluate(path => path.getTotalLength() > 0))
  }
  await checkChart()
  const stroke = await edge.evaluate(path => getComputedStyle(path).stroke)
  await page.locator('.VPSwitchAppearance:visible').click()
  await page.waitForFunction(stroke => {
    const path = document.querySelector('.mermaid svg .edgePaths path')
    return document.documentElement.classList.contains('dark') && path &&
      getComputedStyle(path).stroke !== stroke
  }, stroke)
  await checkChart()

  assert.equal(await page.locator('merror, mjx-merror, [data-mml-node="merror"], [data-mjx-error]').count(), 0)
  const block = page.locator('.vp-doc mjx-container[display="true"]:visible').first()
  async function checkBlock() {
    assert.equal(await block.getAttribute('tabindex'), '0')
    assert.equal(await block.evaluate(el => getComputedStyle(el).display), 'block')
    assert.equal(await block.locator('mjx-assistive-mml').evaluate(el => getComputedStyle(el).position), 'absolute')
  }
  await checkBlock()
  for (const selector of ['mjx-container:not([display])', 'mjx-container[display="true"]']) {
    // 折叠的问答中也有公式，只检查正文中可见的公式。
    const formulas = page.locator(`.vp-doc ${selector}:visible`)
    const count = await formulas.count()
    assert.ok(count > 0, selector)
    // 换行点可将同一公式拆成多个 SVG，逐容器确认有输出，再检查每一段。
    const segments = formulas.locator(':scope > svg:visible')
    assert.equal(await segments.evaluateAll(items => new Set(items.map(svg => svg.parentElement)).size), count, selector)
    assert.ok(await segments.evaluateAll(items => items.every(svg => {
      const math = svg.parentElement.querySelector('mjx-assistive-mml > math')
      return math?.namespaceURI === 'http://www.w3.org/1998/Math/MathML' &&
        math.querySelector('mi, mn, mo, mtext')?.textContent.trim() &&
        !math.closest('[aria-hidden="true"]') && svg.getAttribute('aria-hidden') === 'true' &&
        // 本文的数学符号应有字形，不能退回系统字体或引用失效的字形。
        !svg.querySelector('text, [data-mjx-unknown]') && !math.textContent.includes('\uFFFD') &&
        [...svg.querySelectorAll('use')].every(use => use.getBBox().width > 0)
    })), selector)
    assert.ok(await segments.evaluateAll(items => items.every(svg =>
      [...svg.querySelectorAll('path, use')].some(glyph => {
        const { width, height } = glyph.getBoundingClientRect()
        return width > 0 && height > 0
      })
    )), selector)
    console.log(selector, count)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await block.focus()
  assert.ok(await block.evaluate(el => document.activeElement === el && getComputedStyle(el).overflowX === 'auto'))

  // 从无公式页进入，避免直接加载文章时的样式掩盖客户端导航问题。
  await page.goto(`${origin}/should-know/`)
  assert.equal(await page.locator('mjx-container').count(), 0)
  const entry = await page.evaluateHandle(() => document)
  await page.locator('.vp-doc a[href$="/si-pi/ac-coupling.html"]').click()
  await page.waitForURL(article)
  await checkBlock()
  assert.ok(await entry.evaluate(doc => doc === document))
})
