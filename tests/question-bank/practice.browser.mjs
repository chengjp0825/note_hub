import assert from 'node:assert/strict'
import { withQuestionBankBrowser } from './browser-fixture.mjs'

const storageKey = 'question-bank-ratings'
const groups = [
  ['hardware', 'power-rail-validation', '硬件工程师', 6],
  ['fpga', 'high-speed-interface', 'FPGA 工程师', 2],
  ['embedded-mcu', 'freertos-mechanism', '嵌入式 MCU', 3],
  ['embedded-linux', 'ethernet-debug', '嵌入式 Linux', 3]
]

await withQuestionBankBrowser(async ({ browser, bank, errors }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })
  context.setDefaultTimeout(7500)
  const origin = new URL(bank).origin
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort())
  context.on('page', p => p.on('pageerror', e => errors.push(e)))
  const page = await context.newPage()
  const drawer = page.locator('#question-drawer-title')
  const header = page.locator('.drawer-bar p')
  const review = page.locator('.count .review')
  const show = page.getByRole('button', { name: '查看参考回答' })
  const btn = name => page.getByRole('button', { name, exact: true }).first()
  const settled = async count => {
    await page.locator('.count[aria-busy=false] b').filter({ hasText: '共 ' + count + ' 题' }).waitFor()
  }
  const goto = async params => {
    await page.goto(bank + '?' + new URLSearchParams(params))
    await page.locator('.list, .empty[role=status]').first().waitFor()
  }
  const checkTitle = async row => {
    await drawer.waitFor()
    assert.equal(await drawer.innerText(), row.question)
    assert.equal(new URL(page.url()).searchParams.get('question'), row.id)
  }
  const checkLayout = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  try {
    await goto({ role: 'fpga' })
    const questions = await page.evaluate(async () => {
      const chunk = performance.getEntriesByType('resource').find(e => /\/assets\/chunks\/index\.[^/]+\.js$/.test(e.name))
      return (await import(chunk.name)).default.questions
    })
    const fpga = questions.filter(q => q.roles.includes('fpga'))
    const linux = questions.filter(q => q.roles.includes('embedded-linux'))
    const topic = name => page.locator('#filters-topic button').filter({ hasText: name })
    const checkOptions = async (facet, names) => {
      const row = page.locator('#filters-' + facet)
      assert.ok(await row.getByRole('button', { name: '全部', exact: true }).isVisible())
      const options = await row.locator('button[aria-pressed]').evaluateAll(buttons =>
        buttons.slice(1).map(button => [button.firstChild.textContent.trim(), Number(button.querySelector('small')?.textContent)]))
      const expected = new Map()
      for (const name of names) expected.set(name, (expected.get(name) ?? 0) + 1)
      assert.deepEqual(options.sort(), [...expected].sort(), facet + ' 仅展示实际命中的选项和题数')
    }
    await settled(fpga.length)
    const toggle = page.locator('.filter-toggle')
    const facets = page.locator('#qb-facets')
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    assert.ok(await facets.isHidden())
    assert.ok(await page.locator('#filters-role').isVisible())
    assert.ok(await page.locator('.tools input').isVisible())
    await page.setViewportSize({ width: 390, height: 650 })
    assert.ok(await page.locator('.list .card').nth(1).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
      'FPGA 列表首屏至少应能看到两道完整题目')
    const firstUrl = page.url()
    await toggle.press('Enter')
    await facets.waitFor()
    assert.equal(page.url(), firstUrl)
    for (const name of ['高速接口与 FPGA', '电源与硬件设计', '通信与网络']) {
      const n = fpga.filter(q => q.topic === name).length
      assert.ok(n > 0)
      assert.equal(await topic(name).locator('small').innerText(), String(n))
      assert.ok(await topic(name).isEnabled())
    }
    await checkOptions('company', fpga.flatMap(q => q.companies))
    await checkLayout()
    await page.setViewportSize({ width: 1340, height: 760 })
    await page.goto(bank + 'roles.html')
    await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
    const sidebar = role => page.locator(`.VPSidebar a[href*="?role=${role}#"]`).first()
    await page.evaluate(() => { window.roleNavigation = true })
    await sidebar('fpga').click()
    await settled(fpga.length)
    assert.ok(await facets.isVisible())
    await sidebar('embedded-linux').click()
    await page.waitForURL('**/?role=embedded-linux#filters-role')
    await settled(linux.length)
    assert.ok(await page.evaluate(() => window.roleNavigation))
    assert.deepEqual(await page.locator('.list .card strong').allInnerTexts(), linux.slice(0, 12).map(q => q.question))
    await page.goBack()
    await settled(fpga.length)
    await page.goForward()
    await settled(linux.length)
    await checkOptions('company', linux.flatMap(q => q.companies))
    console.log('PASS 岗位介绍经侧栏连续换岗及前进后退')

    const hardware = questions.filter(q => q.roles.includes('hardware'))
    await goto({ role: 'hardware' })
    await settled(hardware.length)
    await checkOptions('company', hardware.flatMap(q => q.companies))
    assert.equal(await page.locator('.context-section dt:text-is("公司") + dd').innerText(),
      String(new Set(questions.flatMap(q => q.companies)).size))
    for (const [facet, names, limit] of [
      ['topic', hardware.map(q => q.topic), 4],
      ['tag', hardware.flatMap(q => q.tags), 6]
    ]) {
      const more = page.locator('#filters-' + facet + ' .tag-more')
      assert.equal(await more.locator('.more-count').innerText(), String(new Set(names).size - limit))
      await more.click()
      await checkOptions(facet, names)
      await more.click()
    }
    const input = page.locator('.tools input')
    const matches = hardware.filter(q => q.question.includes('示波器'))
    assert.ok(matches.length && matches.length < hardware.length)
    await input.fill('示波器')
    await settled(matches.length)
    await checkOptions('company', matches.flatMap(q => q.companies))
    await checkOptions('topic', matches.map(q => q.topic))
    await checkOptions('tag', matches.flatMap(q => q.tags))
    await input.fill('never-a-valid-question')
    await settled(0)
    for (const facet of ['topic', 'company', 'tag']) await checkOptions(facet, [])
    assert.equal(await facets.locator('.tag-more').count(), 0)
    await input.fill('')
    await settled(hardware.length)
    await checkOptions('company', hardware.flatMap(q => q.companies))
    const sampleQuestion = matches.find(q => q.companies.length && q.tags.length)
    const selectedCompany = sampleQuestion.companies[0]
    const selectedTag = sampleQuestion.tags[0]
    await goto({ role: 'hardware', company: selectedCompany, tag: selectedTag, q: 'never-a-valid-question' })
    await settled(0)
    await checkOptions('company', [])
    await checkOptions('tag', [])
    await btn('清除公司 ' + selectedCompany).click()
    assert.ok(!new URL(page.url()).searchParams.has('company'))
    await btn('清除技术标签 ' + selectedTag).click()
    assert.ok(!new URL(page.url()).searchParams.has('tag'))
    await input.fill('')
    await settled(hardware.length)
    console.log('PASS 公司、专题、标签随岗位和关键词隐藏零题选项，更多数量与全库概览正确')

    await page.setViewportSize({ width: 390, height: 844 })
    await goto({ role: 'hardware' })
    assert.ok(await facets.isVisible(), '记住窄屏下展开筛选的选择')
    const fpgaButton = page.locator('#filters-role button').filter({ hasText: 'FPGA 工程师' })
    await fpgaButton.click()
    await settled(questions.filter(q => q.roles.some(r => ['hardware', 'fpga'].includes(r))).length)
    await page.getByText('满足任一岗位', { exact: true }).waitFor()
    await fpgaButton.hover()
    assert.ok(await page.locator('#filters-role > div').evaluate(async el => {
      await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished))
      const row = el.getBoundingClientRect()
      const selected = el.querySelectorAll('button[aria-pressed=true]')
      // 点击后的悬停样式也不能盖住最后选中的岗位。
      return selected.length === 2 &&
        new Set([...selected].map(button => getComputedStyle(button).color)).size === 1 &&
        [...selected].every(button => {
          const bounds = button.getBoundingClientRect()
          return bounds.left >= row.left - 1 && bounds.right <= row.right + 1
        })
    }))
    const expandable = ['#filters-topic', '#filters-tag']
    for (const selector of expandable) {
      const row = page.locator(selector + ' > div')
      const more = row.locator('.tag-more')
      assert.ok(await more.evaluate(el => {
        const bounds = el.getBoundingClientRect()
        const row = el.parentElement.getBoundingClientRect()
        return bounds.width > 0 && bounds.left >= row.left - 1 && bounds.right <= row.right + 1
      }), selector + ' 收起时应直接看到更多入口')
      await more.click()
      assert.ok(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    }
    // 直接刷新时要同时恢复按钮语义和实际可见选项。
    await page.reload()
    await settled(questions.filter(q => q.roles.some(r => ['hardware', 'fpga'].includes(r))).length)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    for (const selector of expandable) {
      const row = page.locator(selector + ' > div')
      const more = row.locator('.tag-more')
      assert.equal(await more.getAttribute('aria-expanded'), 'true')
      assert.equal(await row.locator('button:visible').count(), await row.locator('button').count())
      await more.click()
      assert.equal(await more.getAttribute('aria-expanded'), 'false')
      assert.ok(await row.locator('button:visible').count() < await row.locator('button').count())
    }
    await checkLayout()
    // FPGA 的 SPI 配置题归入通信与网络，另选一个真实的空交集验证恢复流程。
    const communication = fpga.filter(q => q.topic === '通信与网络')
    assert.ok(communication.some(q => q.id === 'fpga-spi-sampling-edges'))
    await goto({ role: 'fpga', topic: '通信与网络' })
    await settled(communication.length)
    assert.deepEqual(await page.locator('.list .card strong').allInnerTexts(), communication.slice(0, 12).map(q => q.question))
    const emptyTopic = questions.find(q => !fpga.some(item => item.topic === q.topic))?.topic
    assert.ok(emptyTopic, '需要一个没有 FPGA 题目的专题来验证空结果恢复')
    await goto({ role: 'fpga', topic: emptyTopic, source: '保留', pageSize: '5' })
    await settled(0)
    assert.equal(await topic(emptyTopic).count(), 0)
    assert.ok(await btn('清除专题 ' + emptyTopic).isEnabled())
    assert.ok(await btn('清除专题 ' + emptyTopic).isVisible(), '无结果时仍能撤销当前专题')
    await toggle.click()
    assert.ok(await facets.isHidden())
    assert.ok(await btn('清除专题 ' + emptyTopic).isVisible())
    assert.equal(await page.locator('.count-actions button').count(), 0)
    await btn('清除专题 · 查看 ' + fpga.length + ' 题').click()
    await settled(fpga.length)
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), { role: 'fpga', source: '保留', pageSize: '5' })
    await goto({ role: 'embedded-linux', company: '全志科技', topic: '测试与系统工程' })
    await settled(0)
    assert.ok(await facets.isHidden())
    assert.ok(await btn('清除公司 全志科技').isEnabled())
    assert.ok(await btn('清除专题 测试与系统工程').isEnabled())
    const byCompany = linux.filter(q => q.companies.includes('全志科技'))
    const byTopic = linux.filter(q => q.topic === '测试与系统工程')
    await btn('清除公司 · 查看 ' + byTopic.length + ' 题').waitFor()
    await btn('清除专题 · 查看 ' + byCompany.length + ' 题').click()
    await settled(byCompany.length)
    await goto({ role: 'fpga', company: '全志科技', topic: 'MCU 与嵌入式软件' })
    await settled(0)
    await btn('清除其他条件 · 查看 ' + fpga.length + ' 题').click()
    await settled(fpga.length)
    console.log('PASS 岗位与专题交集、零题选项、单条件及多条件恢复')

    await goto({ role: 'hardware,fpga', pageSize: 100 })
    const shared = fpga.find(q => q.roles.includes('hardware') && q.roles.includes('embedded-linux'))
    const sharedCard = page.locator('#qb-card-' + shared.id)
    assert.equal(await sharedCard.locator('.meta-text').first().innerText(), '硬件 / FPGA')
    assert.doesNotMatch(await sharedCard.locator('.card-meta').innerText(), /Linux/)

    // 锚点目标即使在折叠范围内也应可见。手动收起后，打开题目再后退不能把它重新展开。
    const company = linux.find(q => q.companies.length > 1)
    const query = { role: 'embedded-linux', company: company.companies[0], source: 'anchor' }
    await page.setViewportSize({ width: 640, height: 305 })
    await page.goto(bank + '?' + new URLSearchParams(query) + '#filters-company')
    await settled(linux.filter(q => q.companies.includes(query.company)).length)
    const selected = page.locator('#filters-company [aria-pressed=true]')
    assert.ok(await selected.isVisible())
    await page.waitForFunction(() => {
      const option = document.querySelector('#filters-company [aria-pressed=true]')
      const rect = option.getBoundingClientRect()
      return rect.top >= 0 && rect.bottom <= innerHeight &&
        option.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await selected.press('Escape')
    assert.ok(await facets.isHidden())
    assert.ok(await toggle.evaluate(el => el === document.activeElement))
    const multiCompany = page.locator('#qb-card-' + company.id)
    assert.equal(await multiCompany.locator('.meta-text').first().innerText(), '另有 ' + company.companies.slice(1).join('、'))
    await multiCompany.click()
    await checkTitle(company)
    await page.goBack()
    await drawer.waitFor({ state: 'hidden' })
    assert.ok(await facets.isHidden())
    assert.ok(await multiCompany.evaluate(el => document.activeElement === el))
    await btn('清除公司 ' + query.company).click()
    await settled(linux.length)
    assert.equal(new URL(page.url()).hash, '#filters-company')
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), { role: query.role, source: query.source })
    assert.ok(await toggle.evaluate(el => el === document.activeElement))
    console.log('PASS 多岗位与多公司标记、锚点自动展开、手动收起后返回与单项移除')

    const sample = fpga.find(q => q.companies.length === 1 && q.tags.length > 1)
    assert.ok(sample, '需要一题带多个标签的单公司面经题来验证去重')
    await goto({ role: 'fpga', company: sample.companies[0], topic: sample.topic, tagSlug: sample.tagSlugs[0] })
    const first = page.locator('#qb-card-' + sample.id)
    assert.ok(await facets.isHidden())
    assert.equal(await page.locator('.scope button').count(), 3)
    assert.equal(await first.locator('.meta-text').count(), 0)
    assert.deepEqual(await first.locator('.meta-tag').allTextContents(), sample.tags.slice(1, 3).map(t => '#' + t))
    await btn('清除技术标签 ' + sample.tags[0]).click()
    await page.locator('.count[aria-busy=false]').waitFor()
    assert.ok(!new URL(page.url()).searchParams.has('tagSlug'))
    assert.equal(await first.locator('.meta-tag').first().textContent(), '#' + sample.tags[0])
    await btn('清除专题 ' + sample.topic).click()
    await page.locator('.count[aria-busy=false]').waitFor()
    assert.ok(await first.getByText(sample.topic, { exact: true }).isVisible())
    await btn('清除筛选').click()
    await settled(questions.length)
    assert.equal(await page.locator('.scope button').count(), 0)
    assert.equal(await page.locator('.list .card').first().locator('.meta-text').count(), 3)
    console.log('PASS 收起后标签和专题可单独取消，列表不重复展示已选条件')

    const covered = new Set()
    for (const [role, cluster, label, minCount] of groups) {
      const rows = questions.filter(q => q.roles.includes(role) && q.cluster === cluster)
      assert.ok(rows.length >= minCount)
      await goto({ role, cluster })
      await settled(rows.length)
      await page.locator('.list .card').first().click()
      for (const row of rows) {
        await checkTitle(row)
        covered.add(row.id)
        await show.click()
        assert.equal(await page.getByRole('tab', { selected: true }).innerText(), label)
        await checkLayout()
        await page.locator('.drawer-body').evaluate(el => { el.scrollTop = el.scrollHeight })
        await page.locator('.practice-actions .next').click()
        await page.waitForFunction(() => document.querySelector('.drawer-body').scrollTop === 0)
      }
      await checkTitle(rows[0])
      await page.keyboard.press('Escape')
      await drawer.waitFor({ state: 'hidden' })
    }
    assert.ok(covered.size >= 14)
    console.log('PASS 四组 ' + covered.size + ' 题按岗位展示回答、普通循环与切题归顶')

    // 同一道题属于多个岗位时，每个岗位都要能直接进入相应的回答视角。
    const allIds = new Set()
    let views = 0
    for (const [role, , label] of groups) {
      const rows = questions.filter(q => q.roles.includes(role))
      await goto({ role })
      await settled(rows.length)
      await page.locator('.list .card').first().click()
      for (const row of rows) {
        await checkTitle(row)
        await show.click()
        const tab = page.getByRole('tab', { selected: true })
        assert.equal(await tab.innerText(), label, row.id)
        assert.equal(await tab.getAttribute('id'), 'question-answer-tab-' + role)
        allIds.add(row.id)
        views++
        await page.keyboard.press('ArrowRight')
      }
      await checkTitle(rows[0])
    }
    assert.equal(allIds.size, questions.length)
    assert.equal(views, questions.reduce((sum, row) => sum + row.answerViews.length, 0))
    console.log('PASS 全库 ' + allIds.size + ' 题的 ' + views + ' 个默认岗位视角及跨页循环')

    // 两个页面共享隔离的评分存储。本轮队列跨分页，改评和另一页清空均不跳题。
    const other = await context.newPage()
    await other.goto(bank)
    await other.locator('.list .card').first().waitFor()
    const queue = [fpga[5], fpga.at(-1), fpga[0]]
    const ratings = { [queue[0].id]: 'review', [queue[1].id]: 'review', [queue[2].id]: 'uncertain',
      [fpga[2].id]: 'mastered', [questions.find(q => !q.roles.includes('fpga')).id]: 'review' }
    await other.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [storageKey, ratings])
    const params = { role: 'fpga', page: '2', pageSize: '5', source: 'practice' }
    await goto(params)
    await settled(fpga.length)
    await review.filter({ hasText: '复习薄弱题 3' }).waitFor()
    assert.equal(await page.locator('.count-actions .is-primary').getAttribute('id'), 'qb-resume')
    assert.ok(await page.locator('.count .random').isEnabled())
    assert.match(await review.getAttribute('aria-description'), /所有结果页.*需要复习.*还模糊/)
    const scopeTotal = page.locator('.scope-total')
    assert.equal(await scopeTotal.innerText(), '本组已练 4 / ' + fpga.length)
    await page.setViewportSize({ width: 1440, height: 850 })
    assert.equal(await scopeTotal.innerText(), '本组已练 4 / ' + fpga.length)
    assert.equal(await page.locator('.context-section dt:text-is("已练习") + dd').innerText(), '5')
    await page.setViewportSize({ width: 390, height: 844 })
    await checkLayout()
    // 有复习和清除入口时会折成两行，Tab 顺序仍应从左到右、从上到下。
    const tools = page.locator('.count input, .count button')
    const positions = await tools.evaluateAll(controls => controls.map(control => {
      const { left, top, height } = control.getBoundingClientRect()
      return { left, y: top + height / 2 }
    }))
    await tools.first().focus()
    for (let i = 1; i < positions.length; i++) {
      const prev = positions[i - 1]
      const next = positions[i]
      assert.ok(next.y > prev.y + 1 || (Math.abs(next.y - prev.y) <= 1 && next.left > prev.left))
      await page.keyboard.press('Tab')
      assert.ok(await tools.nth(i).evaluate(el => document.activeElement === el))
    }
    // 在同一轮事件循环里检查防抖期间的状态，不依赖 Worker 的实际响应速度。
    assert.ok(await page.locator('.tools input').evaluate(async input => {
      input.value = 'never-a-valid-question'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
      return ['.list .card', '.random', '.review', '.resume'].every(selector => document.querySelector(selector)?.disabled)
    }))
    await settled(0)
    await page.locator('.tools input').fill('')
    await settled(fpga.length)
    await page.locator('.pagination button').last().click()
    await page.locator('.count b').filter({ hasText: '第 2 /' }).waitFor()
    await review.click()
    await checkTitle(queue[0])
    assert.match(await header.innerText(), /1 \/ 3.*薄弱题复习/)
    assert.match(await page.locator('.recall-prompt').innerText(), /所有结果页.*需要复习.*还模糊/)
    assert.ok(await page.locator('.question-context').getByText(queue[0].topic, { exact: true }).isVisible())
    assert.ok(await btn('上一题').isDisabled())
    await show.click()
    const mastered = page.locator('.practice-actions .rating-mastered')
    await mastered.click()
    await page.locator('.practice-actions .rating-mastered[aria-pressed=true]').waitFor()
    await checkTitle(queue[0])
    await btn('下一题').click()
    await checkTitle(queue[1])
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), { ...params, question: queue[1].id })
    await page.goBack()
    await drawer.waitFor({ state: 'hidden' })
    await review.filter({ hasText: '复习薄弱题 2' }).waitFor()
    assert.equal(await scopeTotal.innerText(), '本组已练 4 / ' + fpga.length)
    assert.ok(await review.evaluate(el => el === document.activeElement))
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), params)
    assert.equal(await page.locator('.list .card strong').first().innerText(), fpga[5].question)
    await page.goForward()
    await checkTitle(queue[1])
    assert.match(await header.innerText(), /2 \/ 3.*薄弱题复习/)
    await other.evaluate(() => localStorage.clear())
    await review.waitFor({ state: 'hidden' })
    await page.keyboard.press('ArrowRight')
    await checkTitle(queue[2])
    assert.ok(await btn('下一题').isDisabled())
    await page.keyboard.press('ArrowRight')
    await checkTitle(queue[2])
    await show.click()
    await btn('结束复习').click()
    await drawer.waitFor({ state: 'hidden' })
    assert.equal(await review.count(), 0)
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), params)
    assert.ok(await page.locator('.count .random').evaluate(el => el === document.activeElement))
    console.log('PASS 薄弱题分组保序、分页、改评、前进后退、跨页清空和结束复习')

    await other.evaluate(key => localStorage.setItem(key, '{'), storageKey)
    await page.getByRole('alert').filter({ hasText: '无法读取' }).waitFor()
    assert.equal(await review.count(), 0)
    assert.ok(await btn('随机练习').isEnabled())
    assert.equal(await page.locator('.count-actions .is-primary').getAttribute('id'), 'qb-random')
    await other.evaluate(() => localStorage.clear())
    console.log('PASS 评分不可读时保留普通练习')

    // 模拟浏览器中跨版本保留的复习记录，含已经合并的题号和已下线的题目。
    const alias = 'allwinner-power-sequence-010'
    const previous = questions.find(q => q.aliases.includes(alias))
    const current = questions.find(q => q.id === 'nova-ripple-spec-016')
    await goto({ question: current.id })
    const reloadRound = async ids => {
      await page.evaluate(ids => history.replaceState({
        ...history.state, questionBankDrawer: true, questionBankReview: ids
      }, ''), ids)
      await page.reload()
      await checkTitle(current)
      assert.ok(await btn('下一题').isDisabled())
    }
    await reloadRound([alias, current.id])
    assert.match(await header.innerText(), /2 \/ 2.*薄弱题复习/)
    await page.keyboard.press('ArrowLeft')
    await checkTitle(previous)
    await page.keyboard.press('ArrowRight')
    await checkTitle(current)
    await reloadRound(['retired-id', current.id])
    assert.match(await header.innerText(), /仅查看本题/)
    assert.ok(await btn('上一题').isDisabled())
    console.log('PASS 历史复习题号迁移及失效范围保护')

    const firstArticleId = 'xinkailai-mcu-round2-i2c-bus-recovery-005'
    const question = 'linux-i2c-errors'
    // 原有单题样本已扩成两题，用错误来源验证退化到仅本题时的焦点循环。
    await goto({ question: firstArticleId, practiceArticle: 'bus-spi' })
    await header.filter({ hasText: '仅查看本题' }).waitFor()
    assert.equal(await page.locator('.drawer-bar .nav-btn:disabled').count(), 2)
    await show.click()
    await page.locator('.source-section summary').focus()
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('.drawer-bar .x').evaluate(el => el === document.activeElement))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await page.locator('.source-section summary').evaluate(el => el === document.activeElement))

    await goto({ question: firstArticleId, practiceArticle: 'bus-i2c' })
    const articleRow = questions.find(row => row.id === firstArticleId)
    await page.locator('.question-context').getByText(articleRow.topic, { exact: true }).waitFor()
    await show.click()
    await page.locator('.practice-actions .next').filter({ hasText: '下一题' }).click()
    await checkTitle(questions.find(row => row.id === question))
    await show.click()
    const read = page.locator('.practice-actions .next')
    await read.waitFor()
    const sourceLink = page.locator('.source-section a[href]').last()
    assert.ok(await sourceLink.count())
    assert.equal(await page.locator('.source-section').evaluate(element => element.open), false)
    await page.locator('.source-section summary').focus()
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('.drawer-bar [aria-label="上一题"]').evaluate(el => el === document.activeElement))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await page.locator('.source-section summary').evaluate(el => el === document.activeElement))
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    assert.ok(await sourceLink.evaluate(el => el === document.activeElement))
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('.drawer-bar [aria-label="上一题"]').evaluate(el => el === document.activeElement))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await sourceLink.evaluate(el => el === document.activeElement))
    await other.evaluate(key => new Promise((resolve, reject) => {
      navigator.locks.request(key, () => new Promise(release => {
        window.releaseRatings = release
        resolve()
      })).catch(reject)
    }), storageKey)
    try {
      await mastered.click()
      await read.filter({ hasText: '等待评分保存' }).waitFor()
      assert.equal(await read.getAttribute('href'), null)
      assert.equal(await page.locator('.qb-related-reading a[href]').count(), 0)
    } finally {
      await other.evaluate(() => window.releaseRatings())
    }
    await read.filter({ hasText: '返回原文' }).click()
    await page.waitForURL('**/protocols/hardware/i2c.html')
    assert.equal(await page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key))[id],
      [storageKey, question]), 'mastered')
    console.log('PASS 文章末题的键盘焦点以及评分保存后返回原文')

    await page.setViewportSize({ width: 1280, height: 720 })
    await goto({ role: 'fpga', pageSize: '5', page: '2' })
    await settled(fpga.length)
    assert.ok(await page.locator('.bank').evaluate(el => el.clientWidth > innerWidth / 2),
      '题库主栏不应被空的文章目录挤窄')
    const search = page.locator('.tools input')
    await search.fill('DDR')
    await page.waitForURL(url => url.searchParams.get('q') === 'DDR' && !url.searchParams.has('page'))
    await page.locator('.count[aria-busy=false]').waitFor()
    assert.ok(await search.evaluate(async input => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return input === document.activeElement && scrollY <= 1
    }), '搜索重置页码时不得把输入框卷出屏幕')
    await btn('清除关键词').click()
    await settled(fpga.length)
    assert.ok(await search.evaluate(input => input === document.activeElement && !input.value))
    await btn('下一页').press('Enter')
    await page.locator('.count b').filter({ hasText: '第 2 /' }).waitFor()
    const firstCard = page.locator('.list .card').first()
    assert.equal(await firstCard.locator('strong').innerText(), fpga[5].question)
    assert.ok(await firstCard.evaluate(el => {
      const bounds = el.getBoundingClientRect()
      return document.activeElement === el && bounds.top >= 0 && bounds.bottom <= innerHeight
    }), '键盘翻页后首题应在视口内并获得焦点')
    await page.keyboard.press('Enter')
    await checkTitle(fpga[5])
    await show.press('Enter')
    await page.locator('#question-answer-panel').waitFor()
    assert.ok(await page.locator('.recall-section').evaluate(el => el === document.activeElement))
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('[role=tab][aria-selected=true]').evaluate(el => el === document.activeElement))
    console.log('PASS 搜索原位编辑、键盘翻页和回答视角焦点')
  } finally {
    await context.close()
  }
})
