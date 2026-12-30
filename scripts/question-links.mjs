import { assertKeys, fail, flatId, requiredString } from './question-bank-validation.mjs'

const fields = new Set(['id', 'questions'])
const directories = ['protocols/hardware', 'should-know/si-pi']
export const questionLinkPatterns = directories.map(directory => `${directory}/*.md`)

function articleFile(url, field) {
  const directory = directories.find(dir => typeof url === 'string' && url.startsWith(`/${dir}/`))
  const slug = directory && url.slice(directory.length + 2).replace(/\.html$/, '')
  if (!slug || slug === 'index' || !flatId.test(slug)) {
    fail(directory ? `docs/${directory}` : 'docs', `${field} is invalid: ${String(url)}`)
  }
  // 带扩展名和不带扩展名的地址指向同一篇文章。
  return `docs/${directory}/${slug}.md`
}

export function buildQuestionLinks(entries, questions) {
  const index = new Map(questions.map(({ id, question }) => [id, question]))
  const ids = new Set()
  const pages = new Set()
  const links = []

  for (const [position, { url, frontmatter }] of entries.entries()) {
    if (!Object.hasOwn(frontmatter, 'knowledge')) continue
    const file = articleFile(url, `entries[${position}].url`)
    if (pages.has(file)) fail(file, `duplicate url: ${url}`)
    pages.add(file)

    const { knowledge } = frontmatter
    assertKeys(knowledge, fields, fields, 'knowledge', file)
    const { id, questions: refs } = knowledge
    if (typeof id !== 'string' || !flatId.test(id)) fail(file, 'knowledge.id must be lowercase kebab-case')
    if (ids.has(id)) fail(file, `duplicate knowledge.id: ${id}`)
    ids.add(id)
    const title = requiredString(frontmatter.title, 'title', file)
    if (!Array.isArray(refs) || !refs.length) fail(file, 'knowledge.questions must be a non-empty array')
    const seen = new Set()
    const linked = Array.from(refs, (ref, i) => {
      const field = `knowledge.questions[${i}]`
      if (typeof ref !== 'string' || !index.has(ref)) fail(file, `${field} unknown ID: ${String(ref)}`)
      if (seen.has(ref)) fail(file, `${field} duplicate ID: ${ref}`)
      seen.add(ref)
      return { id: ref, question: index.get(ref) }
    })
    links.push({ id, title, url, questions: linked })
  }
  return links
}

// 文章自身已有有序题号，公共数据中每个题干和文章地址各存一份。
export function indexQuestionLinks(links) {
  const articles = new Map()
  const questions = new Map()
  // 反向阅读按稳定的文章 ID 排序，改标题或移动文件不会打乱顺序。
  for (const { id, title, url, questions: refs } of links.toSorted((a, b) => a.id.localeCompare(b.id, 'en'))) {
    articles.set(id, { title, url, questionIds: refs.map(q => q.id) })
    for (const { id: questionId, question } of refs) {
      if (!questions.has(questionId)) questions.set(questionId, { question, articleIds: [] })
      questions.get(questionId).articleIds.push(id)
    }
  }
  return { articles: Object.fromEntries(articles), questions: Object.fromEntries(questions) }
}

// 使用实际渲染的正文，防止只声明关联却漏放组件，导致只能从题库单向进入文章。
export function checkQuestionPractice(page, frontmatter, content, base, questionsById) {
  if (!Object.hasOwn(frontmatter, 'knowledge')) return
  const file = articleFile('/' + page.replace(/\.md$/, ''), `knowledge in ${page}`)
  const ids = frontmatter.knowledge?.questions
  const body = content.replace(/<!--[\s\S]*?-->/g, '')
  const groups = [...body.matchAll(/<nav(?=\s)[^>]*\saria-label="关联练习"[^>]*>([\s\S]*?)<\/nav>/g)]
  if (groups.length !== 1) fail(file, 'expected exactly one <RelatedQuestions />')
  const anchors = groups[0][1].match(/<a(?:\s[^>]*)?>/g) ?? []
  const hrefs = anchors.map(tag => tag.match(/\shref="([^"]*)"/)?.[1])
  const bank = base.replace(/\/$/, '') + '/question-bank/?question='
  const article = '&practiceArticle=' + encodeURIComponent(frontmatter.knowledge.id)
  if (!Array.isArray(ids) || !ids.length || ids.length !== hrefs.length ||
      ids.some((id, i) => hrefs[i]?.replaceAll('&amp;', '&') !== bank + encodeURIComponent(id) + article)) {
    fail(file, 'rendered practice links do not match knowledge.questions')
  }
  if (questionsById) {
    // 组件直接渲染纯文本。按 Vue SSR 的转义规则比较，不能用题号代替题干。
    const labels = [...groups[0][1].matchAll(/<a(?:\s[^>]*)?>([\s\S]*?)<\/a>/g)]
    const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
    if (ids.some((id, i) => {
      const text = questionsById.get(id)?.question
      return !text || text.replace(/[&<>"']/g, char => escapes[char]) !== labels[i]?.[1]
    })) fail(file, 'rendered practice labels do not match source questions')
  }
}
