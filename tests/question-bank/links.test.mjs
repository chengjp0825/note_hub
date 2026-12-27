import assert from 'node:assert/strict'
import test from 'node:test'
import { buildQuestionLinks } from '../../scripts/question-links.mjs'

const bank = [
  { id: 'q-a', question: '甲', aliases: ['old-a'], answer: '答案' },
  { id: 'q-b', question: '乙', source: '来源' }
]
const url = '/protocols/hardware/spi.html'
const knowledge = { id: 'bus-spi', questions: ['q-b', 'q-a'] }
const spi = { url, frontmatter: { title: '总线', knowledge, extra: true } }
const i2c = {
  url: '/protocols/hardware/i2c',
  frontmatter: { title: '总线', knowledge: { id: 'bus-i2c', questions: ['q-a'] } }
}

test('同名文章可共享题目，保留声明顺序和公开字段，改标题不改变关联', () => {
  const a = { id: 'q-a', question: '甲' }
  const links = buildQuestionLinks([{ url, frontmatter: {} }, spi, i2c], bank)
  assert.deepEqual(links, [
    { id: 'bus-spi', title: '总线', url, questions: [{ id: 'q-b', question: '乙' }, a] },
    { id: 'bus-i2c', title: '总线', url: i2c.url, questions: [a] }
  ])
  const renamed = { url, frontmatter: { title: '新标题', knowledge } }
  assert.deepEqual(buildQuestionLinks([renamed], bank), [{ ...links[0], title: '新标题' }])
})

test('关联字段缺失、格式错误或题目失效时定位到文章与字段', () => {
  const invalid = (value, field) => {
    assert.throws(() => buildQuestionLinks([{ url, frontmatter: { title: '总线', knowledge: value } }], bank),
      error => error.message.includes('docs/protocols/hardware/spi.md') && error.message.includes(field))
  }
  for (const value of [undefined, null, [], 'spi']) invalid(value, 'knowledge')
  invalid({ ...knowledge, extra: true }, 'extra')
  invalid({ id: 'bus-spi' }, 'questions')
  invalid({ questions: ['q-a'] }, 'id')
  for (const id of ['', 1, 'Bus', 'a--b', ' a']) invalid({ ...knowledge, id }, 'knowledge.id')
  for (const questions of [[], 'q-a', [null], [''], ['old-a'], ['gone'], ['q-a', 'q-a']]) {
    invalid({ ...knowledge, questions }, 'knowledge.questions')
  }
  for (const title of [undefined, '  ', 1]) {
    assert.throws(() => buildQuestionLinks([{ url, frontmatter: { title, knowledge } }], bank), /spi\.md.*title/)
  }
})

test('拒绝重复文档 ID 和同一文章的两种地址', () => {
  assert.throws(() => buildQuestionLinks([spi, { ...spi, url: i2c.url }], bank), /i2c\.md.*knowledge\.id/)
  for (const address of [url, url.replace('.html', '')]) {
    assert.throws(() => buildQuestionLinks([spi, { ...i2c, url: address }], bank), /spi\.md.*url/)
  }
})

test('仅接受指定目录下的单层文章地址', () => {
  for (const address of ['https://example.org' + url, '/' + url, '/spi.html', null,
    ...['../spi', 'a/b', '%2e%2e', 'Spi', 'a--b', 'spi.md', 'spi.html?q', 'spi#x']
      .map(name => '/protocols/hardware/' + name)]) {
    assert.throws(() => buildQuestionLinks([{ ...spi, url: address }], bank), /entries\[0\]\.url/)
  }
})
