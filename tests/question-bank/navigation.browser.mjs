import assert from 'node:assert/strict'
import { practiceArticles } from './practice-articles.mjs'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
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
  async function checkList(rows, params, singlePage = false) {
    await drawer.waitFor({ state: 'hidden' })
    await page.waitForFunction(expected => {
      const titles = [...document.querySelectorAll('.list .card strong')].map(el => el.textContent)
      return titles.length === expected.length && expected.every((title, i) => titles[i] === title)
    }, rows.map(row => row.question))
    if (singlePage) {
      await page.locator('.count b').getByText(`共 ${rows.length} 题 · 第 1 / 1 页`, { exact: true }).waitFor()
      assert.equal(await page.locator('.pagination').count(), 0)
    } else {
      assert.match(await page.locator('.pagination span').innerText(), new RegExp(`^第 ${params.page || 1} /`))
    }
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
  const { questions, aliases, indexUrl } = await page.evaluate(async () => {
    const chunk = performance.getEntriesByType('resource').find(entry =>
      /\/assets\/chunks\/index\.[^/]+\.js$/.test(entry.name))
    if (!chunk) throw new Error('未找到题库索引分块')
    const { questions, aliases } = (await import(chunk.name)).default
    return { questions, aliases, indexUrl: chunk.name }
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

  const sample = hardware.find(item => item.companies.length && item.tagSlugs.length)
  assert.ok(sample)
  const combo = { role: 'hardware', company: sample.companies[0], topic: sample.topic }
  const filtered = hardware.filter(item => item.companies.includes(combo.company) && item.topic === combo.topic)
  // 无效标签应在恢复结果前移除，额外参数仍保留。三个侧栏入口应同时高亮。
  await page.goto(link({ ...combo, tagSlug: 'missing-tag-for-test' }))
  await checkList(filtered.slice(0, 12), combo, filtered.length <= 12)
  const links = page.locator('.VPSidebarItem.question-bank-current .link[href]')
  await links.nth(2).waitFor({ state: 'attached' })
  const active = await links.evaluateAll(els => els.map(el => new URL(el.href).searchParams.toString()))
  assert.deepEqual(active.sort(), Object.entries(combo).map(pair => new URLSearchParams([pair]).toString()).sort())
  await cards.first().click()
  await checkDrawer(filtered[0], combo)
  await page.goBack()
  await checkList(filtered.slice(0, 12), combo, filtered.length <= 12)
  const clear = page.getByRole('button', { name: '清除筛选', exact: true })
  assert.equal(await clear.count(), 1)
  await clear.click()
  await checkList(questions.slice(0, 12), {})
  assert.ok(await page.locator('.filter-toggle').evaluate(el => el === document.activeElement))
  await page.locator('.VPSidebarItem.question-bank-current').getByText('全部题目', { exact: true }).waitFor()
  assert.equal(await links.count(), 1)
  console.log('PASS 组合筛选、无效标签清理、侧栏高亮、历史恢复和清空')

  const alias = Object.keys(aliases).find(key => questions.some(row => row.id === aliases[key] && key !== row.id))
  assert.ok(alias, '需要有效的历史题目别名')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(link({ ...deep, question: alias }))
  await checkDrawer(questions.find(row => row.id === aliases[alias]), deep)
  await page.keyboard.press('Escape')
  await checkList(second, deep)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('PASS 移动端别名规范化、直接进入后关闭和未知参数保留')

  const origin = new URL(bank).origin
  // 每篇文章独立记录请求，避免上一个页面后退时的异步加载混入。
  async function newReader(width) {
    const reader = await browser.newPage({ viewport: { width, height: 844 } })
    reader.setDefaultTimeout(8000)
    reader.on('pageerror', error => errors.push(error))
    const requests = []
    reader.on('request', request => requests.push(request.url()))
    await reader.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort())
    const practice = reader.getByRole('navigation', { name: '关联练习' })
    const reading = reader.getByRole('navigation', { name: '关联阅读' })
    const title = reader.locator('#question-drawer-title')
    return { reader, requests, practice, reading, title }
  }
  const related = id => practiceArticles.filter(a => a.questions.includes(id))
    .sort((a, b) => a.id.localeCompare(b.id, 'en')).map(a => origin + a.path)
  async function checkArticle(path, width, ids, articleId, bus) {
    const article = origin + path
    const { reader, requests, practice, reading, title } = await newReader(width)
    await reader.goto(article)
    await practice.waitFor()
    assert.ok(!requests.some(url => /\/assets\/chunks\/index\.[^/]+\.js$/.test(url)))
    assert.equal(await practice.getByRole('link').count(), ids.length)
    for (const [i, id] of ids.entries()) {
      const entry = practice.getByRole('link').nth(i)
      const href = new URL(await entry.getAttribute('href'), article)
      const row = questions.find(q => q.id === id)
      assert.ok(row, id)
      if (bus) assert.ok(row.question.normalize('NFKC').toLowerCase().includes(bus))
      assert.equal(href.href, bank + '?question=' + row.id + '&practiceArticle=' + articleId)
      assert.ok((await entry.innerText()).includes(row.question))
      if (i === 0) assert.ok(!requests.includes(indexUrl), path + ' 点击前加载了题库索引')
      if (width === 1280 && i === 0) {
        // 桌面目录有 100 ms 的尾随滚动回调，覆盖滚动后立即进入无目录的题库。
        await entry.scrollIntoViewIfNeeded()
        await entry.evaluate(() => {
          window.dispatchEvent(new Event('scroll'))
          window.dispatchEvent(new Event('scroll'))
        })
      }
      await entry.click()
      await title.waitFor()
      assert.ok(requests.includes(indexUrl), path + ' 进入题目后未加载题库索引')
      assert.equal(await title.innerText(), row.question)
      assert.equal(reader.url(), href.href)
      assert.equal(await reader.evaluate(() => performance.getEntriesByType('navigation')[0].name), href.href)
      const prev = reader.getByRole('button', { name: '上一题', exact: true }).first()
      const next = reader.getByRole('button', { name: '下一题', exact: true }).first()
      assert.equal(await prev.isDisabled(), i === 0)
      assert.equal(await next.isDisabled(), i === ids.length - 1)
      if (related(id).length > 1) {
        await reader.reload()
        await title.waitFor()
        assert.equal(await title.innerText(), row.question)
        assert.equal(reader.url(), href.href)
      }
      // 从中间题出发须分别能前进和后退，不能把所有非首题都当作末题。
      for (const [step, button, key, reverse] of [[-1, prev, 'ArrowLeft', 'ArrowRight'], [1, next, 'ArrowRight', 'ArrowLeft']]) {
        const other = ids[i + step]
        if (other) {
          await button.click()
          assert.equal(await title.innerText(), questions.find(q => q.id === other).question)
          assert.equal(reader.url(), bank + '?question=' + other + '&practiceArticle=' + articleId)
          await reader.keyboard.press(reverse)
        } else {
          await reader.keyboard.press(key)
        }
        assert.equal(reader.url(), href.href)
        assert.equal(await title.innerText(), row.question)
      }
      const links = reading.getByRole('link')
      const targets = await links.evaluateAll(nodes => nodes.map(a => a.href))
      assert.deepEqual(targets, related(id))
      const back = links.nth(targets.indexOf(article))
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
    assert.ok(!requests.some(url => /\/generated\/question-bank\/details-|\/QuestionAnswer\./.test(url)))
    await reader.close()
  }
  for (const { path, questions: ids, id, bus } of practiceArticles) {
    for (const width of [390, 1280]) await checkArticle(path, width, ids, id, bus)
    console.log('PASS 390 和 1280 像素文章练习、返回与按需加载', id, ids.length)
  }
  const { reader, practice, reading, title } = await newReader(390)
  const unlinked = hardware.find(row => !related(row.id).length)
  assert.ok(unlinked)
  await reader.goto(bank + '?question=' + unlinked.id)
  await title.waitFor()
  assert.equal(await reading.count(), 0)

  // 列表打开的抽屉有独立历史记录。关联阅读返回后关闭，后退一次应离开列表。
  const previous = reader.url()
  const listUrl = bank + '?cluster=spi-protocol'
  const spi = questions.find(row => row.cluster === 'spi-protocol' && related(row.id).includes(origin + '/protocols/hardware/spi.html'))
  assert.ok(spi)
  await reader.goto(listUrl)
  await reader.locator('.list .card').filter({ hasText: spi.question }).click()
  await reading.locator('a[href$="/protocols/hardware/spi.html"]').click()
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

  const invalid = bank + '?question=' + spi.id + '&practiceArticle=bus-i2c'
  await reader.goto(invalid)
  await title.waitFor()
  assert.equal(await title.innerText(), spi.question)
  assert.equal(await reader.locator('.drawer-bar .nav-btn:disabled').count(), 2)
  for (const key of ['ArrowRight', 'ArrowLeft']) {
    await reader.keyboard.press(key)
    assert.equal(await title.innerText(), spi.question)
    assert.equal(reader.url(), invalid)
  }
  await reader.close()
  console.log('PASS 练习文章与题号不匹配时只能查看本题')
})
