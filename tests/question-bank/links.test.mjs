import assert from 'node:assert/strict'
import test from 'node:test'
import { validateFile } from '../../scripts/check-staged-doc-links.mjs'
import {
  buildQuestionLinks, checkQuestionPractice, indexQuestionLinks, questionLinkPatterns
} from '../../scripts/question-links.mjs'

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

test('旧文直达练习时分别校验本地路径和一个正式题号，忽略锚点中的问号', () => {
  const file = 'docs/interview-questions/linux/linux-driver.md'
  const check = url => validateFile(file, `[练习](${url})`)
  for (const target of ['/question-bank/?question=linux-module-probe', '../../question-bank/?role=hardware&question=linux-device-tree-nodes#filters-role',
    '/question-bank/index.md?question=linux-module-probe', '/protocols/hardware/spi.md?from=old#spi', '#section?question=bad']) {
    assert.deepEqual(check(target), [], target)
  }
  for (const target of ['/question-bank/?question=', '/question-bank/?question=bad', '/question-bank/?question=allwinner-power-sequence-010',
    '/question-bank/?question=linux-module-probe&question=linux-device-tree-nodes', '/gone/?question=linux-module-probe#title']) {
    assert.deepEqual(check(target), [{ file, target }])
  }
})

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

test('跨目录同文件名可共享题目，文章 ID 全局唯一', () => {
  assert.deepEqual(questionLinkPatterns, ['protocols/hardware/*.md', 'should-know/si-pi/*.md'])
  const page = { ...i2c, url: '/should-know/si-pi/spi' }
  const html = { ...spi, url: page.url + '.html' }
  const links = buildQuestionLinks([page, spi], bank)
  assert.deepEqual(links.map(link => link.url), [page.url, url])
  assert.deepEqual(links[0].questions, [links[1].questions[1]])
  assert.throws(() => buildQuestionLinks([spi, html], bank), /docs\/should-know\/si-pi\/spi\.md.*knowledge\.id/)
  assert.throws(() => buildQuestionLinks([page, html], bank), /docs\/should-know\/si-pi\/spi\.md.*duplicate url/)
})

test('仅接受指定目录下的单层文章地址', () => {
  const invalid = ['index', 'index.html', '', '../spi', 'a/b', '%2e%2e', 'a%2fb', 'Spi', 'a--b', 'spi.md', 'spi.html?q', 'spi#x']
  for (const address of ['https://example.org' + url, '/' + url, '/spi.html', null, '/should-know/si-pi2/spi',
    ...['/protocols/hardware/', '/should-know/si-pi/'].flatMap(dir => invalid.map(name => dir + name))]) {
    assert.throws(() => buildQuestionLinks([{ ...spi, url: address }], bank), /entries\[0\]\.url/)
  }
})

test('按题号反查多篇同名文章，顺序不依赖扫描顺序，公共索引只含题干和导航字段', () => {
  const links = buildQuestionLinks([spi, i2c], bank)
  const data = indexQuestionLinks(links)
  assert.deepEqual(data, {
    articles: {
      'bus-i2c': { title: '总线', url: i2c.url, questionIds: ['q-a'] },
      'bus-spi': { title: '总线', url, questionIds: ['q-b', 'q-a'] }
    },
    questions: {
      'q-a': { question: '甲', articleIds: ['bus-i2c', 'bus-spi'] },
      'q-b': { question: '乙', articleIds: ['bus-spi'] }
    }
  })
  assert.equal(JSON.stringify(data), JSON.stringify(indexQuestionLinks([...links].reverse())))
  assert.deepEqual(links[0].questions.map(q => q.id), knowledge.questions)
})

test('原型同名的合法 ID 在生成和序列化后仍可独立读取', () => {
  const special = { id: 'constructor', questions: ['constructor'] }
  const links = buildQuestionLinks([{ url, frontmatter: { title: '同名', knowledge: special } }],
    [{ id: 'constructor', question: '甲' }])
  const { articles, questions } = JSON.parse(JSON.stringify(indexQuestionLinks(links)))
  assert.deepEqual(articles.constructor, { title: '同名', url, questionIds: ['constructor'] })
  assert.deepEqual(questions.constructor, { question: '甲', articleIds: ['constructor'] })
})

test('实际练习导航必须唯一，包含全部按声明顺序排列的站内题目链接', () => {
  const check = (content, base = '/') =>
    checkQuestionPractice('protocols/hardware/spi.md', spi.frontmatter, content, base)
  const group = body => `<nav class="related-questions" aria-label="关联练习" data-v-test><!--[-->${body}<!--]--></nav>`
  const link = (id, base = '/') => `<a href="${base}question-bank/?question=${id}&amp;practiceArticle=bus-spi" data-v-test>练习</a>`
  const valid = group(link('q-b') + link('q-a'))
  check(valid)
  assert.throws(() => check(valid.replace('bus-spi', 'bus-i2c')), /knowledge.questions/)
  assert.throws(() => check(valid.replace('&amp;practiceArticle=bus-spi', '')), /knowledge.questions/)
  check(group(link('q-b', '/notes/') + link('q-a', '/notes/')), '/notes/')
  assert.throws(() => check(valid, '/notes/'), /spi\.md.*knowledge.questions/)
  for (const body of ['', '<pre>&lt;RelatedQuestions /&gt;</pre>', `<!--${valid.replaceAll(/<!--.*?-->/g, '')}-->`,
    valid + valid, valid.replace('关联练习', '关联阅读')]) {
    assert.throws(() => check(body), /spi\.md.*RelatedQuestions/)
  }
  for (const body of ['', link('q-b'), link('q-b') + link('q-b'), link('q-a') + link('q-b'),
    link('q-b') + link('q-a') + '<a>缺地址</a>', link('q-b') + link('q-a', 'https://example.org/')]) {
    assert.throws(() => check(group(body)), /spi\.md.*knowledge.questions/)
  }
})

test('独立清单核验三题的顺序和题干，整组缺失或题号正确但题干错误都拒绝', () => {
  const rows = new Map([['q-b', { question: '乙' }], ['q-c', { question: 'A & B' }], ['q-a', { question: '甲' }]])
  const expected = { knowledge: { id: 'bus-spi', questions: [...rows.keys()] } }
  const check = html => checkQuestionPractice('protocols/hardware/spi.md', expected, html, '/', rows)
  const group = ids => '<nav aria-label="关联练习">' + ids.map(id =>
    `<a href="/question-bank/?question=${id}&amp;practiceArticle=bus-spi">${rows.get(id).question.replace('&', '&amp;')}</a>`
  ).join('') + '</nav>'
  const html = group([...rows.keys()])
  check(html)
  assert.throws(() => check(''), /RelatedQuestions/)
  assert.throws(() => check(group(['q-a', 'q-c', 'q-b'])), /knowledge.questions/)
  assert.throws(() => check(html.replace('A &amp; B', '甲')), /labels/)
})

test('扫描目录外的关联声明在页面构建时也会报错，普通页面不受影响', () => {
  for (const page of ['protocols/hardware/index.md', 'should-know/si-pi/sub/spi.md', 'other/spi.md']) {
    checkQuestionPractice(page, {}, '', '/')
    assert.throws(() => checkQuestionPractice(page, spi.frontmatter, '', '/'), /knowledge in .*\.md is invalid/)
  }
})
