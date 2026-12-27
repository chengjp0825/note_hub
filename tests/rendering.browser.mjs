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
  await page.goto(`${origin}/should-know/si-pi/ac-coupling.html`)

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

  assert.equal(await page.locator('mjx-merror, [data-mml-node="merror"], [data-mjx-error]').count(), 0)
  const block = page.locator('.vp-doc mjx-container[display="true"]:visible').first()
  assert.equal(await block.getAttribute('tabindex'), '0')
  assert.equal(await block.evaluate(el => getComputedStyle(el).display), 'block')
  assert.equal(await block.locator('mjx-assistive-mml').evaluate(el => getComputedStyle(el).position), 'absolute')
  for (const selector of ['mjx-container:not([display])', 'mjx-container[display="true"]']) {
    // 折叠的问答中也有公式，只检查正文中可见的公式。
    const formulas = page.locator(`.vp-doc ${selector}:visible > svg:visible`)
    const count = await formulas.count()
    assert.ok(count > 0, selector)
    assert.ok(await formulas.evaluateAll(items => items.every(svg =>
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
})
