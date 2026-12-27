import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { createQuestionBankClient } from '../../docs/.vitepress/lib/question-bank-client.ts'
import { computeContentVersion, fetchQuestionDetail, requireContentVersion } from '../../docs/.vitepress/lib/question-bank-version.mjs'

const mismatch = { code: 'QUESTION_BANK_VERSION_MISMATCH' }

test('相同内容版本稳定，单独修改答案或索引都会改变版本', () => {
  const index = { questions: [{ id: 'q', shard: 0 }] }
  const shard = { questions: { q: { answer: '原答案' } } }
  const compute = () => computeContentVersion(index, [shard], createHash('sha256'))
  const version = compute()
  index.contentVersion = shard.contentVersion = version
  assert.equal(compute(), version)
  assert.equal(requireContentVersion(shard, requireContentVersion(index)), version)
  shard.questions.q.answer = '新答案'
  assert.notEqual(compute(), version)
  shard.questions.q.answer = '原答案'
  index.questions[0].shard = 1
  assert.notEqual(compute(), version)
})

test('索引与分片均拒绝缺失、空白或非法版本', () => {
  for (const contentVersion of [undefined, null, '', '  ', 1]) {
    assert.throws(() => requireContentVersion({ contentVersion }), mismatch)
    assert.throws(() => requireContentVersion({ contentVersion }, 'current'), mismatch)
  }
})

test('缺失索引版本时不发请求，分片缺版本时拒绝返回', async () => {
  const url = '/details-00.json'
  await assert.rejects(fetchQuestionDetail(url, {}, () => assert.fail('不应发出请求')), mismatch)
  await assert.rejects(fetchQuestionDetail(url, { contentVersion: 'current' }, () => Response.json({})), mismatch)
})

test('错版分片不进入成功缓存，重试成功后复用', async () => {
  let calls = 0
  const request = async (url) => {
    assert.equal(url, '/details-00.json?v=current')
    return Response.json({
      version: 1, schemaVersion: 2, questions: {},
      contentVersion: ++calls === 1 ? 'old' : 'current'
    })
  }
  const client = createQuestionBankClient({
    loadDetails: () => fetchQuestionDetail('/details-00.json', { contentVersion: 'current' }, request)
  })
  await assert.rejects(client.loadDetails(0), mismatch)
  const result = await client.loadDetails(0)
  assert.equal(result.contentVersion, 'current')
  assert.equal(await client.loadDetails(0), result)
  assert.equal(calls, 2)
})
