import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, shallowRef } from 'vue'
import { useQuestionFilters } from '../../docs/.vitepress/composables/useQuestionFilters.ts'
import { useQuestionProgress } from '../../docs/.vitepress/composables/useQuestionProgress.ts'
import { QUESTION_ROLE_KEYS, searchQuestionIndex, type QuestionIndexItem, type QuestionRating } from '../../docs/.vitepress/lib/question-bank-client.ts'
import {
  hasQuestionFilters, matchesQuestionSidebar, parseQuestionBankQuery, readQuestionFilters,
  serializeQuestionBankQuery
} from '../../docs/.vitepress/lib/question-bank-query.ts'

function item(id: string, company: string, topic: string, tags: string[]): QuestionIndexItem {
  return {
    id, companies: [company], topic, tags, tagSlugs: tags.map(tag => tag.toLowerCase()),
    roles: [company === '甲' ? 'hardware' : 'fpga'], question: id, sources: [], shard: 0,
    hardware_modules: [], design_stages: [], interview_role: '', depth: '', cluster: null,
    answerViews: [], aliases: []
  }
}

const rows = [
  item('a', '甲', '通信', ['SPI', 'GPIO']),
  item('b', '乙', '通信', ['I2C', 'GPIO']),
  item('c', '甲', '供电', ['LDO'])
]

test('专题与公司各排除自己，保留其余交集、关键词及多岗位并集', () => {
  const shared = { ...rows[1], roles: ['hardware', 'fpga'] as QuestionIndexItem['roles'], cluster: 'bus' }
  const list = [rows[0], shared, rows[2]]
  const result = searchQuestionIndex(list, { roles: ['hardware', 'fpga'], topic: '通信', company: '甲' })
  assert.deepEqual(result.ids, ['a'])
  assert.deepEqual([...result.counts.topics], [['通信', 1], ['供电', 1]])
  assert.deepEqual([...result.counts.companies], [['甲', 1], ['乙', 1]])
  assert.deepEqual([...result.counts.tags], [['SPI', 1], ['GPIO', 1]])
  for (const f of [{ roles: ['fpga'] }, { cluster: 'bus' }, { query: 'i2c' }, { tagSlug: 'i2c' }]) {
    const { ids, counts } = searchQuestionIndex(list, { ...f, topic: '供电' })
    assert.deepEqual(ids, [])
    assert.deepEqual([...counts.topics], [['通信', 1]])
    assert.equal(counts.companies.size, 0)
  }
})

test('三类筛选只显示有题的选项，切换同一维度时保留其他可选项和全库统计', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const filters = scope.run(() => useQuestionFilters(shallowRef(rows), shallowRef(null)))!
  const options = () => filters.getFacetOptions(searchQuestionIndex(rows, filters.currentFilters()).counts)
  filters.restoreFilters({ company: '甲', topic: '通信' })
  assert.deepEqual(options().companies, ['甲', '乙'])
  assert.deepEqual(options().topics.visible, ['通信', '供电'])
  assert.deepEqual(options().tags.visible, ['GPIO', 'SPI'])
  filters.query.value = 'LDO'
  assert.deepEqual(options().companies, [])
  assert.deepEqual(options().topics, { visible: ['供电'], remaining: 0, preview: '供电' })
  assert.deepEqual(options().tags.visible, [])
  assert.equal(filters.topic.value, '通信')
  filters.selectAllTopic()
  assert.deepEqual(options().companies, ['甲'])
  assert.deepEqual(options().tags.visible, ['LDO'])
  assert.equal(filters.companies.value.length, 2)
  assert.equal(filters.totalTags.value, 4)
  filters.restoreFilters({ tagSlug: 'gpio', cluster: 'missing' })
  assert.equal(filters.activeTagLabel.value, 'GPIO')
  assert.deepEqual(options().tags, { visible: [], remaining: 0, preview: undefined })
  filters.cluster.value = null
  assert.deepEqual(options().tags.visible, ['GPIO', 'I2C', 'LDO', 'SPI'])
})

test('空结果按单个条件恢复，保留范围和其余筛选', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const filters = scope.run(() => useQuestionFilters(shallowRef(rows), shallowRef(null)))!
  filters.restoreFilters({ roles: ['fpga'], topic: '供电' })
  const choices = filters.recoveryOptions.value
  assert.deepEqual(choices.map(o => [o.label, o.count]), [['专题', 1], ['岗位', 1]])
  choices[0].clear()
  assert.equal(filters.topic.value, null)
  assert.deepEqual(filters.roles.value, ['fpga'])
  filters.restoreFilters({ roles: ['fpga'], cluster: 'empty' })
  assert.deepEqual(filters.recoveryOptions.value.map(o => o.label), ['题组'])
  assert.equal(filters.clusterLabel.value, 'empty')
  filters.restoreFilters({ cluster: 'power-rail-validation', hardwareModules: ['clock', 'new-module'] })
  assert.equal(filters.clusterLabel.value, '电源轨验证')
  assert.deepEqual(filters.moduleLabels.value, ['时钟', 'new-module'])
})

test('侧栏与列表共用查询语义，忽略页码、抽屉和额外参数', () => {
  const read = (s: string) => readQuestionFilters(new URLSearchParams(s))
  const url = '?role=hardware,%20fpga&company=乙&hardware_module=bus,clk&hardware_module=io&q=+a+&page=2&question=x&keep=1'
  const active = read(url)
  assert.deepEqual(active.hardwareModules, ['bus', 'clk', 'io'])
  for (const link of ['role=fpga', 'role=hardware&company=乙', 'hardware_module=clk', 'q=a']) {
    assert.ok(matchesQuestionSidebar(active, read(link)), link)
  }
  for (const link of ['', 'role=fpga&company=甲', 'topic=通信', 'hardware_module=ddr', 'q=b']) {
    assert.equal(matchesQuestionSidebar(active, read(link)), false, link)
  }
  assert.ok(matchesQuestionSidebar(read('q=+&page=2&question=x'), read('')))
  assert.ok(hasQuestionFilters(read('cluster=one')))
  const params = serializeQuestionBankQuery(url, parseQuestionBankQuery(url))
  assert.deepEqual(readQuestionFilters(params), { ...active, query: 'a' })
  assert.equal(params.get('keep'), '1')
  assert.equal(params.get('question'), 'x')
})

test('历史恢复先校验岗位和标签，改变上游筛选时同步清理 slug 和显示名', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const filters = scope.run(() => useQuestionFilters(shallowRef(rows), shallowRef(null)))!
  filters.restoreFilters(parseQuestionBankQuery('?role=hardware,hardware,unknown&topic=通信&tagSlug=i2c'))
  assert.deepEqual(filters.roles.value, ['hardware'])
  assert.equal(filters.activeTagLabel.value, null)
  assert.equal(filters.tagSlug.value, null)
  filters.restoreFilters({ roles: QUESTION_ROLE_KEYS, topic: '通信', tagSlug: 'spi', query: '  a ', cluster: 'foo' })
  assert.deepEqual(filters.roles.value, [])
  assert.equal(filters.activeTagLabel.value, 'SPI')
  assert.equal(filters.availableTagCounts.value.get('GPIO'), 2)
  assert.equal(filters.currentFilters().query, 'a')
  filters.toggleCompany('乙')
  await nextTick()
  assert.equal(filters.tagSlug.value, null)
  assert.equal(filters.tag.value, null)
  assert.equal(filters.availableTagCounts.value.get('GPIO'), 1)
  filters.toggleTag('I2C')
  filters.toggle('hardware')
  await nextTick()
  assert.equal(filters.tag.value, null)
  filters.clear()
  assert.equal(filters.hasActiveFilters.value, false)
  assert.equal(filters.totalTags.value, 4)
})

test('折叠时仍显示选中的低频标签和专题，重建页面时恢复会话偏好', async t => {
  const data = new Map<string, string>()
  const sessionStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { data.set(key, value) }
  }
  const scope = effectScope()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage } })
  t.after(() => {
    scope.stop()
    Reflect.deleteProperty(globalThis, 'window')
  })
  const questions = shallowRef(Array.from({ length: 9 }, (_, i) => item(String(i), '乙', '主题' + i, ['T' + i])))
  const create = () => scope.run(() => useQuestionFilters(questions, shallowRef(null)))!
  const options = (f: ReturnType<typeof create>) =>
    f.getFacetOptions(searchQuestionIndex(questions.value, f.currentFilters()).counts)
  const filters = create()
  filters.toggleTag('T8')
  assert.equal(options(filters).tags.visible.at(-1), 'T8')
  assert.equal(options(filters).tags.remaining, 2)
  assert.deepEqual(options(filters).topics.visible, ['主题8'])
  filters.selectAllTag()
  filters.toggleTopic('主题8')
  assert.equal(options(filters).topics.visible.at(-1), '主题8')
  assert.equal(options(filters).topics.remaining, 4)
  assert.equal(options(filters).topics.preview, '主题8')
  filters.clear()
  filters.tagsExpanded.value = true
  await nextTick()
  const restored = create()
  assert.equal(options(restored).tags.visible.length, 9)
  assert.equal(options(restored).topics.visible.length, 4)
})

test('筛选内与全库复习进度独立更新，忽略库外记录及原型属性', () => {
  const questions = shallowRef([...rows, item('constructor', '甲', '通信', ['SPI'])])
  const items = shallowRef([rows[1]])
  const ratings = shallowRef<Record<string, QuestionRating>>({ a: 'mastered', c: 'review', unknown: 'review' })
  const progress = useQuestionProgress(questions, items, ratings)
  assert.equal(progress.totalReviewedCount.value, 2)
  assert.equal(progress.reviewedCount.value, 0)
  ratings.value = { a: 'mastered', b: 'uncertain', c: 'review' }
  assert.equal(progress.reviewedCount.value, 1)
  assert.equal(progress.unpracticedCount.value, 1)
  assert.deepEqual(progress.ratingCounts.value, { mastered: 1, uncertain: 1, review: 1 })
  assert.equal(progress.percent(progress.totalReviewedCount.value), 75)
  questions.value = []
  assert.equal(progress.percent(0), 0)
})

test('薄弱题从当前完整结果中先取需要复习再取还模糊，同组保序，旧快照不随改评变动', () => {
  const items = shallowRef([rows[2], rows[1], rows[0]])
  const ratings = shallowRef<Record<string, QuestionRating>>({ a: 'review', b: 'review', c: 'uncertain', outside: 'review' })
  const { reviewItems } = useQuestionProgress(shallowRef(rows), items, ratings)
  const round = reviewItems.value
  assert.deepEqual(round.map(q => q.id), ['b', 'a', 'c'])
  ratings.value = { b: 'mastered', c: 'review' }
  assert.deepEqual(reviewItems.value.map(q => q.id), ['c'])
  assert.deepEqual(round.map(q => q.id), ['b', 'a', 'c'])
  items.value = [rows[0]]
  assert.deepEqual(reviewItems.value, [])
})

test('顺序练习按筛选结果排除三种已评分题，范围变化不影响全库，清空后恢复', () => {
  const extra = item('constructor', '甲', '通信', ['SPI'])
  const questions = shallowRef([...rows, extra])
  const items = shallowRef([rows[2], extra, rows[0], rows[1]])
  const ratings = shallowRef<Record<string, QuestionRating>>({ a: 'mastered', b: 'review', c: 'uncertain' })
  const { remainingItems, reviewedCount, totalReviewedCount } = useQuestionProgress(questions, items, ratings)
  assert.deepEqual(remainingItems.value, [extra])
  items.value = [extra, rows[1]]
  assert.equal(reviewedCount.value, 1)
  assert.equal(totalReviewedCount.value, 3)
  ratings.value = {}
  assert.deepEqual(remainingItems.value, [extra, rows[1]])
  assert.equal(reviewedCount.value, 0)
  items.value = []
  assert.deepEqual(remainingItems.value, [])
})
