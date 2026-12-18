import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createQuestionBankClient,
  extractAnswerPoints,
  filterQuestions,
  migrateQuestionRatings,
  normalizeQuestionQuery,
  parseQuestionBankQuery,
  serializeQuestionBankQuery,
  type InterviewProbes,
  type QuestionBankIndex,
  type QuestionDetailShard,
  type QuestionIndexItem
} from '../../docs/.vitepress/lib/question-bank-client.ts'

const aliases = {
  'nova-low-voltage-ripple-017': 'nova-ripple-spec-016',
  'allwinner-power-sequence-010': 'nova-power-test-015'
}

test('resolves retired IDs and canonicalizes the question query without losing filters', () => {
  const result = normalizeQuestionQuery(
    '?question=nova-low-voltage-ripple-017&role=hardware,fpga&keep=value',
    aliases
  )

  assert.equal(result.questionId, 'nova-ripple-spec-016')
  assert.equal(result.changed, true)
  assert.equal(result.params.get('question'), 'nova-ripple-spec-016')
  assert.equal(result.params.get('keep'), 'value')
  assert.deepEqual(parseQuestionBankQuery(result.params, aliases).roles, ['hardware', 'fpga'])
})

test('serializes legacy tag and Phase 3 filters while preserving unknown query keys', () => {
  const params = serializeQuestionBankQuery('?question=q1&custom=kept', {
    roles: ['hardware', 'fpga'],
    tagSlug: 'power-design',
    cluster: 'dcdc-selection-efficiency',
    hardwareModules: ['power-conversion']
  })

  assert.equal(params.get('question'), 'q1')
  assert.equal(params.get('custom'), 'kept')
  assert.equal(params.get('role'), 'hardware,fpga')
  assert.equal(params.get('tagSlug'), 'power-design')
  assert.equal(params.get('cluster'), 'dcdc-selection-efficiency')
  assert.deepEqual(params.getAll('hardware_module'), ['power-conversion'])
})

test('migrates retired ratings without overwriting current ratings and is idempotent', () => {
  const storage = createMemoryStorage({
    'question-bank-ratings': JSON.stringify({
      'nova-low-voltage-ripple-017': 'review',
      'allwinner-power-sequence-010': 'mastered'
    })
  })
  const validIds = new Set(['nova-ripple-spec-016', 'nova-power-test-015'])

  const migrated = migrateQuestionRatings(storage, aliases, validIds)
  assert.deepEqual(migrated, {
    'nova-ripple-spec-016': 'review',
    'nova-power-test-015': 'mastered'
  })
  assert.equal(storage.getItem('question-bank-ratings'), JSON.stringify(migrated))
  assert.deepEqual(migrateQuestionRatings(storage, aliases, validIds), migrated)

  storage.setItem('question-bank-ratings', JSON.stringify({
    'nova-low-voltage-ripple-017': 'review',
    'nova-ripple-spec-016': 'uncertain'
  }))
  const conflict = migrateQuestionRatings(storage, aliases, validIds)
  assert.equal(conflict['nova-ripple-spec-016'], 'uncertain')
  assert.equal(Object.hasOwn(conflict, 'nova-low-voltage-ripple-017'), false)
})

test('extracts ordered answer points and excludes only a trailing reference bullet', () => {
  const points = extractAnswerPoints(`## 作答要点
- 先检查 \`I²C\` 总线状态。
- 再依据波形确认上升时间。

- 参考：[器件手册](https://example.com/datasheet)。`)

  assert.deepEqual(points, [
    '先检查 `I²C` 总线状态。',
    '再依据波形确认上升时间。'
  ])
  assert.deepEqual(extractAnswerPoints('## 其他标题\n- 不应提取'), [])
})

test('filters by OR roles, company, Chinese tag or slug, cluster, and hardware module', () => {
  const questions = [
    makeQuestion({
      id: 'a',
      roles: ['hardware'],
      companies: ['华睿科技'],
      tags: ['电源设计'],
      tagSlugs: ['power-design'],
      cluster: 'dcdc-selection-efficiency',
      hardware_modules: ['power-conversion']
    }),
    makeQuestion({
      id: 'b',
      roles: ['fpga'],
      companies: ['诺瓦星云'],
      tags: ['高速接口'],
      tagSlugs: ['high-speed-interface'],
      cluster: null,
      hardware_modules: ['high-speed-serial']
    })
  ]

  assert.deepEqual(filterQuestions(questions, { roles: ['hardware', 'fpga'] }).map((q) => q.id), ['a', 'b'])
  assert.deepEqual(filterQuestions(questions, { company: '华睿科技', tag: '电源设计' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { tag: 'high-speed-interface' }).map((q) => q.id), ['b'])
  assert.deepEqual(filterQuestions(questions, { tagSlug: 'power-design' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, {
    cluster: 'dcdc-selection-efficiency',
    hardwareModules: ['power-conversion']
  }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { company: '不存在' }), [])
})

test('caches index, probes, and detail shard requests in memory', async () => {
  const counts = { index: 0, probes: 0, details: 0 }
  const index = {
    version: 1,
    schemaVersion: 2,
    questions: [],
    aliases: {},
    stats: { totalQuestions: 0 }
  } as unknown as QuestionBankIndex
  const probes = { version: 1, schemaVersion: 2, probes: [] } as InterviewProbes
  const details = { version: 1, schemaVersion: 2, questions: {} } as QuestionDetailShard
  const client = createQuestionBankClient({
    loadIndex: () => { counts.index += 1; return index },
    loadProbes: () => { counts.probes += 1; return probes },
    loadDetails: () => { counts.details += 1; return details }
  })

  await Promise.all([client.loadIndex(), client.loadIndex()])
  await Promise.all([client.loadProbes(), client.loadProbes()])
  await Promise.all([client.loadDetails(2), client.loadDetails(2)])
  assert.deepEqual(counts, { index: 1, probes: 1, details: 1 })
})

function createMemoryStorage(initial: Record<string, string>) {
  const values = new Map(Object.entries(initial))
  return {
    getItem(key: string) {
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      values.set(key, value)
    }
  }
}

function makeQuestion(overrides: Partial<QuestionIndexItem>): QuestionIndexItem {
  return {
    id: 'sample',
    question: '示例问题',
    roles: ['hardware'],
    companies: ['华睿科技'],
    topic: '电源与硬件设计',
    tags: ['电源设计'],
    tagSlugs: ['power-design'],
    answerViews: ['hardware'],
    sources: [],
    hardware_modules: ['power-conversion'],
    design_stages: ['selection'],
    interview_role: 'tradeoff',
    depth: 'L2',
    cluster: null,
    aliases: [],
    shard: 0,
    ...overrides
  }
}
