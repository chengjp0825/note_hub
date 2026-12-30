import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createQuestionBankClient,
  extractAnswerPoints,
  filterQuestions,
  matchesQuestion,
  matchesQuestionFilters,
  matchesQuestionKeyword,
  migrateQuestionRatings,
  normalizeQuestionQuery,
  parseQuestionBankQuery,
  QUESTION_RATINGS_KEY,
  readQuestionRatings,
  resolveQuestionId,
  saveQuestionRating,
  serializeQuestionBankQuery,
  withQuestionDrawerState,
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

test('parses and serializes page and pageSize with clamped defaults', () => {
  const parsed = parseQuestionBankQuery('?page=3&pageSize=24&question=q1')
  assert.equal(parsed.page, 3)
  assert.equal(parsed.pageSize, 24)
  assert.equal(parsed.questionId, 'q1')

  const serialized = serializeQuestionBankQuery('?custom=kept&question=q1&page=3&pageSize=24', {
    roles: ['fpga'],
    page: 2,
    pageSize: 24
  })
  assert.equal(serialized.get('page'), '2')
  assert.equal(serialized.get('pageSize'), '24')
  assert.equal(serialized.get('custom'), 'kept')
  assert.equal(serialized.get('question'), 'q1')

  const defaults = serializeQuestionBankQuery('?page=4&pageSize=48&custom=kept', {
    page: 1,
    pageSize: 12
  })
  assert.equal(defaults.has('page'), false)
  assert.equal(defaults.has('pageSize'), false)
  assert.equal(defaults.get('custom'), 'kept')

  const clamped = parseQuestionBankQuery('?page=2.9&pageSize=999')
  assert.equal(clamped.page, 2)
  assert.equal(clamped.pageSize, 100)

  const invalid = parseQuestionBankQuery('?page=0&pageSize=-3')
  assert.equal(invalid.page, null)
  assert.equal(invalid.pageSize, null)

  const garbage = parseQuestionBankQuery('?page=abc&pageSize=')
  assert.equal(garbage.page, null)
  assert.equal(garbage.pageSize, null)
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

test('reads current ratings through alias chains without writing back', () => {
  assert.equal(QUESTION_RATINGS_KEY, 'question-bank-ratings')
  const chain = { A: 'B', B: 'C' }
  const ids = new Set(['C'])
  let raw: string | null = null
  const storage = {
    getItem(key: string) {
      assert.equal(key, QUESTION_RATINGS_KEY)
      return raw
    },
    setItem() { assert.fail('只读快照不应写回评分') }
  }
  assert.deepEqual(readQuestionRatings(storage, chain, ids), {})
  raw = JSON.stringify({ A: 'review', future: 'uncertain' })
  assert.deepEqual(readQuestionRatings(storage, chain, ids), { C: 'review' })
  raw = JSON.stringify({ A: 'review', C: 'mastered', future: 'uncertain' })
  assert.deepEqual(readQuestionRatings(storage, chain, ids), { C: 'mastered' })
})

test('propagates storage and validation errors when reading ratings', () => {
  const read = (raw: string) => readQuestionRatings({ getItem: () => raw }, {}, new Set(['A']))
  assert.throws(() => read('{'), /invalid JSON/)
  assert.throws(() => read('[]'), /must be an object/)
  assert.throws(() => read('{"future":"bad"}'), /invalid rating/)
  const storage = { getItem() { throw new Error('denied') } }
  assert.throws(() => readQuestionRatings(storage, {}, new Set()), /denied/)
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

test('keeps newer ratings across migration and saves in an older bank', () => {
  const storage = createMemoryStorage({})
  const current = new Set(['A', 'B'])
  const older = new Set(['A'])
  assert.deepEqual(saveQuestionRating(storage, {}, current, 'B', 'review'), { B: 'review' })
  assert.deepEqual(migrateQuestionRatings(storage, {}, older), {})
  assert.deepEqual(saveQuestionRating(storage, {}, older, 'A', 'mastered'), { A: 'mastered' })
  assert.deepEqual(migrateQuestionRatings(storage, {}, current), { A: 'mastered', B: 'review' })
})

test('merges successive saves from tabs that loaded the same initial ratings', () => {
  const storage = createMemoryStorage({})
  const ids = new Set(['A', 'B'])
  const tab = () => {
    assert.deepEqual(migrateQuestionRatings(storage, {}, ids), {})
    return (id: string) => saveQuestionRating(storage, {}, ids, id, 'review')
  }
  const first = tab()
  const second = tab()
  first('A')
  assert.deepEqual(second('B'), { A: 'review', B: 'review' })
  assert.deepEqual(migrateQuestionRatings(storage, {}, ids), { A: 'review', B: 'review' })
})

test('preserves canonical ratings through chains and skips redundant writes', () => {
  const storage = createMemoryStorage({
    'question-bank-ratings': JSON.stringify({ A: 'review', B: 'review', C: 'mastered' })
  })
  const chain = { A: 'B', B: 'C' }
  const ids = new Set(['C', 'D'])
  const expected = { C: 'mastered', D: 'review' }
  assert.deepEqual(saveQuestionRating(storage, chain, ids, 'D', 'review'), expected)
  assert.equal(storage.getItem('question-bank-ratings'), JSON.stringify(expected))
  storage.setItem = () => { throw new Error('quota') }
  assert.deepEqual(migrateQuestionRatings(storage, chain, ids), expected)
  assert.deepEqual(saveQuestionRating(storage, chain, ids, 'A', 'mastered'), expected)
  assert.throws(() => saveQuestionRating(storage, chain, ids, 'A', 'review'), /quota/)
})

test('refuses to overwrite corrupt ratings even after a successful initial read', () => {
  const storage = createMemoryStorage({})
  const ids = new Set(['A'])
  migrateQuestionRatings(storage, {}, ids)
  for (const raw of ['{', 'null', '[]', '{"A":"mastered","B":"invalid"}']) {
    storage.setItem('question-bank-ratings', raw)
    assert.throws(() => migrateQuestionRatings(storage, {}, ids))
    assert.throws(() => saveQuestionRating(storage, {}, ids, 'A', 'review'))
    assert.equal(storage.getItem('question-bank-ratings'), raw)
  }
  storage.getItem = () => { throw new Error('denied') }
  assert.throws(() => saveQuestionRating(storage, {}, ids, 'A', 'review'), /denied/)
})

test('resolveQuestionId ignores prototype keys and follows alias chains', () => {
  assert.equal(resolveQuestionId('constructor', {}), 'constructor')
  assert.equal(resolveQuestionId('toString', {}), 'toString')
  assert.equal(resolveQuestionId('retired', { retired: 'constructor' }), 'constructor')
  assert.equal(resolveQuestionId('a', { a: 'b', b: 'c' }), 'c')
})

test('migrates ratings through multi-hop alias chains and keeps self-aliased ratings', () => {
  const chainAliases = { B: 'C', A: 'B' }
  const chainStorage = createMemoryStorage({
    'question-bank-ratings': JSON.stringify({ A: 'review' })
  })
  const chained = migrateQuestionRatings(chainStorage, chainAliases, new Set(['C']))
  assert.deepEqual(chained, { C: 'review' })
  assert.equal(chainStorage.getItem('question-bank-ratings'), JSON.stringify({ C: 'review' }))

  const selfStorage = createMemoryStorage({
    'question-bank-ratings': JSON.stringify({ A: 'review' })
  })
  const selfMigrated = migrateQuestionRatings(selfStorage, { A: 'A' }, new Set(['A']))
  assert.deepEqual(selfMigrated, { A: 'review' })
  assert.equal(selfStorage.getItem('question-bank-ratings'), JSON.stringify({ A: 'review' }))
})

test('keeps throwing contract for malformed ratings payloads without overwriting storage', () => {
  const invalidJson = createMemoryStorage({ 'question-bank-ratings': '{not-json' })
  assert.throws(() => migrateQuestionRatings(invalidJson, {}, new Set()), /invalid JSON/)
  assert.equal(invalidJson.getItem('question-bank-ratings'), '{not-json')

  const nonObject = createMemoryStorage({ 'question-bank-ratings': '["mastered"]' })
  assert.throws(() => migrateQuestionRatings(nonObject, {}, new Set()), /must be an object/)
  assert.equal(nonObject.getItem('question-bank-ratings'), '["mastered"]')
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
  assert.deepEqual(filterQuestions(questions, { tag: '高速接口' }).map((q) => q.id), ['b'])
  assert.deepEqual(filterQuestions(questions, { tag: 'high-speed-interface' }), [])
  assert.deepEqual(filterQuestions(questions, { tag: '电源设计', tagSlug: 'power-design' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { tagSlug: 'power-design' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, {
    cluster: 'dcdc-selection-efficiency',
    hardwareModules: ['power-conversion']
  }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { company: '不存在' }), [])
})

test('matches topic, hardware module, and role slug or label in structured and text filters', () => {
  const questions = [
    makeQuestion({
      id: 'a',
      roles: ['hardware'],
      topic: '电源与硬件设计',
      tags: ['电源设计'],
      tagSlugs: ['power-design'],
      hardware_modules: ['power-conversion']
    }),
    makeQuestion({
      id: 'b',
      roles: ['fpga'],
      topic: '高速接口设计',
      tags: ['高速接口'],
      tagSlugs: ['high-speed-interface'],
      hardware_modules: ['high-speed-serial']
    })
  ]

  assert.deepEqual(filterQuestions(questions, { topic: '高速接口设计' }).map((q) => q.id), ['b'])
  assert.deepEqual(filterQuestions(questions, { query: '电源与硬件设计' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { query: 'power-conversion' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { query: '硬件工程师' }).map((q) => q.id), ['a'])
  assert.deepEqual(filterQuestions(questions, { query: 'hardware' }).map((q) => q.id), ['a'])
  assert.equal(matchesQuestionFilters(questions[1], {
    topic: '高速接口设计',
    hardwareModules: ['high-speed-serial']
  }), true)
  assert.equal(matchesQuestionFilters(questions[1], { topic: '电源与硬件设计' }), false)
  assert.equal(matchesQuestionFilters(questions[1], { hardwareModules: ['power-conversion'] }), false)
  assert.equal(matchesQuestionFilters(questions[0], { tag: '电源设计' }), true)
  assert.equal(matchesQuestionFilters(questions[0], { tag: 'power-design' }), false)
})

test('matches Chinese and multi-term keywords with worker/main-thread parity', () => {
  const questions = [
    makeQuestion({
      id: 'eth',
      question: '千兆以太网 PHY 的时钟与复位应如何设计？',
      roles: ['hardware', 'fpga'],
      companies: ['诺瓦星云'],
      topic: '通信与网络',
      tags: ['高速接口'],
      tagSlugs: ['high-speed-interface'],
      hardware_modules: ['ethernet']
    }),
    makeQuestion({
      id: 'ddr',
      question: 'DDR4 写均衡训练如何排查？',
      roles: ['fpga'],
      companies: ['全志科技'],
      topic: '高速接口与 FPGA',
      tags: ['高速接口'],
      tagSlugs: ['high-speed-interface'],
      hardware_modules: ['ddr']
    })
  ]

  assert.deepEqual(filterQuestions(questions, { query: '以太网' }).map((q) => q.id), ['eth'])
  assert.deepEqual(filterQuestions(questions, { query: '训练' }).map((q) => q.id), ['ddr'])
  assert.deepEqual(filterQuestions(questions, { query: 'DDR 训练' }).map((q) => q.id), ['ddr'])
  assert.deepEqual(filterQuestions(questions, { query: '工程师' }).map((q) => q.id), ['eth', 'ddr'])
  assert.equal(matchesQuestionKeyword(questions[0], '以太网'), true)
  assert.equal(matchesQuestionKeyword(questions[0], 'ddr'), false)

  for (const query of ['以太网', '训练', 'DDR 训练', '高速接口', 'fpga', '工程师', '　']) {
    const filters = { query }
    assert.deepEqual(
      questions.filter((question) => matchesQuestion(question, filters)).map((question) => question.id),
      filterQuestions(questions, filters).map((question) => question.id),
      `query: ${query}`
    )
  }
})

test('only marks drawer history state for pushed entries and clears it on close', () => {
  assert.deepEqual(withQuestionDrawerState(null, true, 'push'), { questionBankDrawer: true })
  assert.deepEqual(withQuestionDrawerState({ scroll: 10 }, true, 'push'), {
    scroll: 10,
    questionBankDrawer: true
  })
  assert.deepEqual(withQuestionDrawerState({ scroll: 10 }, true, 'replace'), { scroll: 10 })
  assert.deepEqual(withQuestionDrawerState({ scroll: 10, questionBankDrawer: true }, true, 'replace'), {
    scroll: 10,
    questionBankDrawer: true
  })
  assert.deepEqual(withQuestionDrawerState({ scroll: 10, questionBankDrawer: true }, false, 'replace'), {
    scroll: 10
  })
  assert.deepEqual(withQuestionDrawerState('stale', true, 'replace'), {})
})

test('caches index, probes, and detail shard requests in memory', async () => {
  const counts = { index: 0, probes: 0, details: 0 }
  const index = {
    version: 1,
    schemaVersion: 2,
    contentVersion: 'test',
    questions: [],
    aliases: {},
    stats: {
      totalQuestions: 0,
      companies: [],
      roles: [],
      topics: [],
      tags: [],
      hardwareModules: [],
      clusters: []
    }
  } as unknown as QuestionBankIndex
  const probes = { version: 1, schemaVersion: 2, probes: [] } as InterviewProbes
  const details = { version: 1, schemaVersion: 2, contentVersion: 'test', questions: {} } as QuestionDetailShard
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

test('兼容旧面经索引，按题号校验原始面经、公司和编题依据', async () => {
  const source = {
    rawQuestion: '示例原题', classification: 'GENERAL' as const, company: '华睿科技', role: '硬件',
    rounds: ['一面'], year: null, location: null, platform: '测试', url: null, author: '示例',
    sourceType: '测试', transcription: '示例', questionBankIds: ['sample'], probeIds: []
  }
  const legacy = makeQuestion({ sources: [source] })
  const foundation = makeQuestion({ id: 'concept', companies: [], origin: 'foundation', basis: '原理练习' })
  const scenario = { ...foundation, id: 'lab', origin: 'scenario', basis: '模拟故障' }
  const read = (...questions: unknown[]) => createQuestionBankClient({
    loadIndex: () => ({
      version: 1, schemaVersion: 2, contentVersion: 'test', questions, aliases: {},
      stats: { totalQuestions: questions.length, companies: [], roles: [], topics: [], tags: [],
        hardwareModules: [], clusters: [] }
    }) as QuestionBankIndex,
    loadProbes: () => assert.fail(), loadDetails: () => assert.fail()
  }).loadIndex()
  const mixed = [legacy, foundation, scenario]
  assert.deepEqual((await read(...mixed)).questions, mixed)
  await read({ ...legacy, origin: 'interview' })
  for (const invalid of [
    { ...legacy, origin: null }, { ...legacy, origin: '__proto__' }, { ...legacy, basis: '编写题' },
    { ...legacy, companies: ['其他公司'] }, { ...legacy, sources: [] },
    { ...legacy, sources: [{ ...source, questionBankIds: ['lab'] }] },
    { ...legacy, sources: [{ ...source, classification: 'PROJECT' }] },
    { ...foundation, basis: '  ' }, { ...scenario, basis: undefined },
    { ...foundation, sources: [source] }, { ...scenario, companies: ['华睿科技'] }
  ]) {
    await assert.rejects(read(invalid), /Invalid question-bank index payload/)
  }
})

test('rejects null index, probes, and detail payloads with validation errors', async () => {
  const client = createQuestionBankClient({
    loadIndex: () => null as unknown as QuestionBankIndex,
    loadProbes: () => null as unknown as InterviewProbes,
    loadDetails: () => null as unknown as QuestionDetailShard
  })

  await assert.rejects(client.loadIndex(), /Invalid question-bank index payload/)
  await assert.rejects(client.loadProbes(), /Invalid interview probes payload/)
  await assert.rejects(client.loadDetails(0), /Invalid question detail shard/)
})

test('rejects structurally malformed nested payloads', async () => {
  const client = createQuestionBankClient({
    loadIndex: () => ({
      version: 1,
      schemaVersion: 2,
      contentVersion: 'test',
      questions: [{ id: 'broken' }],
      aliases: {},
      stats: {
        totalQuestions: 1,
        companies: [],
        roles: [],
        topics: [],
        tags: [],
        hardwareModules: [],
        clusters: []
      }
    }) as unknown as QuestionBankIndex,
    loadProbes: () => ({
      version: 1,
      schemaVersion: 2,
      probes: [{ id: 'broken' }]
    }) as unknown as InterviewProbes,
    loadDetails: () => ({
      version: 1,
      schemaVersion: 2,
      contentVersion: 'test',
      questions: { broken: { answers: {} } }
    }) as unknown as QuestionDetailShard
  })

  await assert.rejects(client.loadIndex(), /Invalid question-bank index payload/)
  await assert.rejects(client.loadProbes(), /Invalid interview probes payload/)
  await assert.rejects(client.loadDetails(0), /Invalid question detail shard/)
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
