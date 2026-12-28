import assert from 'node:assert/strict'
import test from 'node:test'
import MiniSearch from 'minisearch'
import {
  filterQuestions, searchQuestionIndex, QUESTION_ROLE_LABELS, type QuestionBankFilters, type QuestionIndexItem
} from '../../docs/.vitepress/lib/question-bank-client.ts'

test('Worker 复用索引，按全字段子串筛选后仅对有词结果排名', async t => {
  const postMessage = t.mock.fn()
  const worker = { postMessage, onmessage: null as unknown as (event: { data: unknown }) => void }
  Object.defineProperty(globalThis, 'self', { configurable: true, value: worker })
  t.after(() => Reflect.deleteProperty(globalThis, 'self'))
  await import('../../docs/.vitepress/workers/question-search.worker.ts')
  const search = t.mock.method(MiniSearch.prototype, 'search')
  const send = (data: unknown) => {
    worker.onmessage({ data })
    return postMessage.mock.calls.at(-1)!.arguments[0]
  }
  const questions = ['xSPI', 'SPI', 'qSPI', 'UART'].map((question, i) => ({
    id: String(i), question, roles: ['embedded-mcu'], companies: ['Acme'],
    topic: '总线', tags: ['时序'], tagSlugs: ['timing'], hardware_modules: ['DMA'],
    cluster: i === 1 ? 'other' : 'bus'
  })) as QuestionIndexItem[]
  const init = { type: 'init', questions, roleLabels: QUESTION_ROLE_LABELS }
  assert.deepEqual(send(init), { type: 'ready' })
  function check(filters: QuestionBankFilters, ids: string[], ranked = ids) {
    assert.deepEqual(filterQuestions(questions, filters).map(item => item.id), ids)
    assert.deepEqual(send({ type: 'search', requestId: 7, ...filters }),
      { type: 'results', requestId: 7, ids: ranked, counts: searchQuestionIndex(questions, filters).counts })
  }
  check({}, ['0', '1', '2', '3'])
  check({ query: '  \t ', cluster: 'bus' }, ['0', '2', '3'])
  assert.equal(search.mock.callCount(), 0)
  check({ query: 'sPi' }, ['0', '1', '2'], ['1', '0', '2'])
  check({ query: '嵌入式 ＭＣＵ  acME\t总线 时序 timING dMa uart' }, ['3'])
  check({ query: 'SPI uart' }, [])
  check({ query: 'spi', roles: ['embedded-mcu'], hardwareModules: ['DMA'],
    company: 'Acme', topic: '总线', tag: '时序', tagSlug: 'timing', cluster: 'bus' }, ['0', '2'])
  check({ query: 'spi', hardwareModules: ['ADC'] }, [])
  assert.deepEqual(send({ ...init, questions: questions.slice(3) }), { type: 'ready' })
  assert.deepEqual(send({ type: 'search', requestId: 8, query: 'spi' }),
    { type: 'results', requestId: 8, ids: [], counts: searchQuestionIndex([], {}).counts })
  questions.push({ ...questions[3], id: '4', question: 'UART 场景排查', companies: [],
    sources: [], origin: 'scenario', basis: '模拟通信异常' })
  assert.deepEqual(send(init), { type: 'ready' })
  check({ roles: ['embedded-mcu'], topic: '总线', tagSlug: 'timing' }, ['0', '1', '2', '3', '4'])
  check({ query: '场景排查' }, ['4'])
  check({ company: 'Acme', query: 'UART' }, ['3'])
  check({ company: 'Acme', query: '场景排查' }, [])
})
