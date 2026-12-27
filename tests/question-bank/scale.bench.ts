// node --experimental-strip-types tests/question-bank/scale.bench.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import {
  createQuestionBankClient, filterQuestions, QUESTION_ROLE_LABELS
} from '../../docs/.vitepress/lib/question-bank-client.ts'
import { root, index, scaledIndex } from './scale-fixture.ts'

const sizes = (json: string) => ({ bytes: Buffer.byteLength(json), gzip: gzipSync(json).length })

async function median(run: () => unknown) {
  await run()
  const times = []
  for (let i = 0; i < 7; i++) {
    const start = performance.now()
    await run()
    times.push(performance.now() - start)
  }
  return Number(times.sort((a, b) => a - b)[3].toFixed(3))
}

type Reply = { type: 'ready' } | { type: 'results'; requestId: number; ids: string[] }
let reply: Reply | undefined
const worker = {
  postMessage(message: Reply) { reply = message },
  onmessage: null as unknown as (event: { data: unknown }) => void
}
function send(data: unknown): Reply {
  reply = undefined
  worker.onmessage({ data })
  assert.ok(reply)
  return reply
}

async function benchmark(scale: number) {
  const payload = scaledIndex(scale)
  const { questions } = payload
  const json = JSON.stringify(payload)
  const withoutSources = JSON.stringify({
    ...payload, questions: questions.map(({ sources, ...rest }) => rest)
  })
  // 主线程直接过滤，初始化仅模拟解析和客户端校验，实际站点通过动态导入加载。
  const mainInit = await median(() => createQuestionBankClient({
    loadIndex: () => JSON.parse(json),
    loadProbes: () => assert.fail(),
    loadDetails: () => assert.fail()
  }).loadIndex())
  const workerInit = await median(() => {
    assert.deepEqual(send({ type: 'init', questions, roleLabels: QUESTION_ROLE_LABELS }), { type: 'ready' })
  })
  console.log({ scale, count: questions.length, full: sizes(json), withoutSources: sizes(withoutSources),
    mainInit, workerInit })
  const roles = ['fpga']
  const query = '电源'
  for (const filters of [{ roles }, { query }, { roles, query }]) {
    const main = () => filterQuestions(questions, filters).map(item => item.id)
    const search = () => send({ type: 'search', requestId: 1, ...filters })
    const mainMs = await median(main)
    const workerMs = await median(search)
    const ids = main()
    const result = search()
    assert.equal(result.type, 'results')
    assert.equal(result.requestId, 1)
    assert.ok(ids.length > 0 && ids.length < questions.length)
    assert.deepEqual([...result.ids].sort(), ids.sort())
    console.log({ filters, hits: ids.length, mainMs, workerMs })
  }
}

console.log(process.version, '预热 1 次，7 次中位数（ms）。内存 self 不含线程、消息复制和浏览器开销。')
console.log('紧凑 JSON 与本地 gzip 字节数。重复语料可能高估压缩率，无法模拟词表增长。')
for (const shard of new Set(index.questions.map(item => item.shard))) {
  const file = `details-${String(shard).padStart(2, '0')}.json`
  const raw = readFileSync(resolve(root, '../../../public/generated/question-bank', file), 'utf8')
  const detail = JSON.parse(raw)
  assert.equal(detail.contentVersion, index.contentVersion)
  console.log(file, Object.keys(detail.questions).length, sizes(JSON.stringify(detail)))
}

Object.defineProperty(globalThis, 'self', { configurable: true, value: worker })
try {
  await import('../../docs/.vitepress/workers/question-search.worker.ts')
  for (const scale of [1, 10, 100]) await benchmark(scale)
} finally {
  Reflect.deleteProperty(globalThis, 'self')
}
