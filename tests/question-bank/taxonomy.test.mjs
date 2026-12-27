import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { parse, stringify } from 'yaml'
import { loadTaxonomy, validateTaxonomy } from '../../scripts/question-bank-taxonomy.mjs'

const file = path.resolve('content/question-bank-taxonomy.yaml')
const source = fs.readFileSync(file, 'utf8')
const original = parse(source, { stringKeys: true })

test('分类结构错误应先于内容指纹检查报出', () => {
  const invalid = (modify, pattern) => {
    const data = structuredClone(original)
    modify(data)
    assert.throws(() => validateTaxonomy(data, file), pattern)
  }
  invalid(data => { data.version = '2' }, /version/)
  invalid(data => { data.unknown = [] }, /unknown fields/)
  invalid(data => { delete data.tags }, /missing required fields/)
  invalid(data => { data.tags[0].extra = true }, /unknown fields/)
  invalid(data => { data.tags[1].label = data.tags[0].label }, /label/)
  invalid(data => { data.tags[1].slug = data.tags[0].slug }, /slug/)
  invalid(data => { Object.values(data.topics)[0].tags = ['missing-tag'] }, /missing-tag/)
  invalid(data => { data.tags.push({ slug: 'unused-tag', label: '无归属标签' }) }, /unused-tag/)
  invalid(data => { data.depths[0] = 'L4' }, /depths/)
  invalid(data => { data.hardware_modules = [] }, /hardware_modules/)
  invalid(data => { data.design_stages.push('bad_stage') }, /design_stages/)
  invalid(data => { data.interview_roles.push(' untrimmed') }, /interview_roles/)
  invalid(data => { data.clusters.push(data.clusters[0]) }, /clusters/)
})

function fixture(t) {
  fs.mkdirSync('.notehub-build', { recursive: true })
  const root = fs.mkdtempSync(path.resolve('.notehub-build/taxonomy-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'content'))
  const yaml = path.join(root, 'content/question-bank-taxonomy.yaml')
  const lock = path.join(root, 'content/question-bank-taxonomy.sha256')
  fs.copyFileSync('content/question-bank-taxonomy.sha256', lock)
  return { root, yaml, lock }
}

test('同名数字键和字符串键不能在转换为对象时静默覆盖', t => {
  const { root, yaml } = fixture(t)
  const conflicting = `topics:\n  1: {tags: [missing]}\n  "1": {tags: [${original.tags[0].slug}]}`
  fs.writeFileSync(yaml, stringify(original).replace(/^topics:$/m, conflicting))
  assert.throws(() => loadTaxonomy(root), { code: 'DUPLICATE_KEY' })
})

test('排版不改变指纹，新增分类需显式更新指纹，且更新后仍校验结构', t => {
  const { root, yaml, lock } = fixture(t)
  const fingerprint = data => createHash('sha256').update(JSON.stringify(data)).digest('hex')
  fs.writeFileSync(yaml, '# 注释\n' + stringify(original))
  assert.deepEqual(loadTaxonomy(root).taxonomy, original)

  const updated = structuredClone(original)
  const topic = Object.keys(updated.topics)[0]
  updated.tags.push({ slug: 'new-tag', label: '扩展标签' })
  updated.topics[topic].tags.push('new-tag')
  updated.clusters.push('new-cluster')
  fs.writeFileSync(yaml, stringify(updated))
  assert.throws(() => loadTaxonomy(root), new RegExp(fingerprint(updated)))
  assert.equal(fs.readFileSync(lock, 'utf8').trim(), fingerprint(original))
  fs.writeFileSync(lock, fingerprint(updated) + '\n')
  const result = loadTaxonomy(root)
  assert.equal(result.tagBySlug.get('new-tag').label, '扩展标签')
  assert.ok(result.topicTags.get(topic).has('new-tag'))
  assert.ok(result.clusters.has('new-cluster'))

  updated.tags[0].slug = 'bad_slug'
  fs.writeFileSync(yaml, stringify(updated))
  fs.writeFileSync(lock, fingerprint(updated))
  assert.throws(() => loadTaxonomy(root), /slug/)
})
