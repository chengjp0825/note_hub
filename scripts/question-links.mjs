import { assertKeys, fail, flatId, requiredString } from './question-bank-validation.mjs'

const fields = new Set(['id', 'questions'])
const articleUrl = /^\/protocols\/hardware\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.html)?$/

export function buildQuestionLinks(entries, questions) {
  const index = new Map(questions.map(({ id, question }) => [id, question]))
  const ids = new Set()
  const pages = new Set()
  const links = []

  for (const [position, { url, frontmatter }] of entries.entries()) {
    if (!Object.hasOwn(frontmatter, 'knowledge')) continue
    const match = typeof url === 'string' && articleUrl.exec(url)
    if (!match) fail('docs/protocols/hardware', `entries[${position}].url is invalid: ${String(url)}`)
    // 带扩展名和不带扩展名的地址指向同一篇文章。
    const file = `docs/protocols/hardware/${match[1]}.md`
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
