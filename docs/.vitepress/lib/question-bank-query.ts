export const DEFAULT_QUESTION_PAGE_SIZE = 12
export const MAX_QUESTION_PAGE_SIZE = 100

export interface QuestionBankFilters {
  roles?: string[]
  company?: string | null
  topic?: string | null
  tag?: string | null
  tagSlug?: string | null
  query?: string | null
  cluster?: string | null
  hardwareModules?: string[]
}

export interface QuestionBankQueryState extends QuestionBankFilters {
  page?: number | null
  pageSize?: number | null
}

export interface ParsedQuestionBankQuery extends QuestionBankQueryState {
  questionId: string | null
}

export function resolveQuestionId(id: string, aliases: Record<string, string>): string {
  const visited = new Set<string>()
  let resolved = id
  while (Object.hasOwn(aliases, resolved) && aliases[resolved] && !visited.has(resolved)) {
    visited.add(resolved)
    resolved = aliases[resolved]
  }
  return resolved
}

export function readQuestionFilters(params: URLSearchParams): QuestionBankFilters {
  return {
    roles: splitValues(params.get('role')),
    company: params.get('company'),
    topic: params.get('topic'),
    tag: params.get('tag'),
    tagSlug: params.get('tagSlug'),
    query: params.get('q'),
    cluster: params.get('cluster'),
    hardwareModules: params.getAll('hardware_module').flatMap(splitValues)
  }
}

const scalarFilters = ['company', 'topic', 'tag', 'tagSlug', 'cluster'] as const

export function hasQuestionFilters(filters: QuestionBankFilters): boolean {
  return Boolean(filters.roles?.length || filters.hardwareModules?.length || filters.query?.trim() ||
    scalarFilters.some(key => filters[key]))
}

// 侧栏的每个入口只约束自己声明的筛选维度，页码和抽屉不影响高亮。
export function matchesQuestionSidebar(active: QuestionBankFilters, target: QuestionBankFilters): boolean {
  if (!hasQuestionFilters(target)) return !hasQuestionFilters(active)
  return (!target.roles?.length || target.roles.some(role => active.roles?.includes(role))) &&
    (!target.hardwareModules?.length || target.hardwareModules.some(name => active.hardwareModules?.includes(name))) &&
    (!target.query?.trim() || target.query.trim() === active.query?.trim()) &&
    scalarFilters.every(key => !target[key] || target[key] === active[key])
}

export function parseQuestionBankQuery(
  search: string | URLSearchParams,
  aliases: Record<string, string> = {}
): ParsedQuestionBankQuery {
  const params = toSearchParams(search)
  const rawQuestionId = params.get('question')
  const questionId = rawQuestionId ? resolveQuestionId(rawQuestionId, aliases) : null

  return {
    ...readQuestionFilters(params),
    page: normalizeQuestionPage(params.get('page')),
    pageSize: normalizeQuestionPageSize(params.get('pageSize')),
    questionId
  }
}

export function serializeQuestionBankQuery(
  search: string | URLSearchParams,
  filters: QuestionBankQueryState
): URLSearchParams {
  const params = toSearchParams(search)
  setOrDelete(params, 'role', filters.roles?.length ? filters.roles.join(',') : null)
  setOrDelete(params, 'company', filters.company || null)
  setOrDelete(params, 'topic', filters.topic || null)
  setOrDelete(params, 'tag', filters.tag || null)
  setOrDelete(params, 'tagSlug', filters.tagSlug || null)
  setOrDelete(params, 'q', filters.query?.trim() || null)
  setOrDelete(params, 'cluster', filters.cluster || null)
  const page = normalizeQuestionPage(filters.page)
  setOrDelete(params, 'page', page && page > 1 ? String(page) : null)
  const pageSize = normalizeQuestionPageSize(filters.pageSize) ?? DEFAULT_QUESTION_PAGE_SIZE
  setOrDelete(params, 'pageSize', pageSize !== DEFAULT_QUESTION_PAGE_SIZE ? String(pageSize) : null)
  params.delete('hardware_module')
  for (const module of filters.hardwareModules || []) params.append('hardware_module', module)
  return params
}

export function normalizeQuestionPage(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  const page = Math.floor(parsed)
  return page >= 1 ? page : null
}

export function normalizeQuestionPageSize(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 1) return null
  return Math.min(MAX_QUESTION_PAGE_SIZE, Math.floor(parsed))
}

export function normalizeQuestionQuery(
  search: string | URLSearchParams,
  aliases: Record<string, string>
): { params: URLSearchParams; questionId: string | null; changed: boolean } {
  const params = toSearchParams(search)
  const previous = params.get('question')
  const questionId = previous ? resolveQuestionId(previous, aliases) : null
  if (previous && questionId && previous !== questionId) params.set('question', questionId)
  return { params, questionId, changed: Boolean(previous && questionId && previous !== questionId) }
}

function toSearchParams(search: string | URLSearchParams): URLSearchParams {
  if (search instanceof URLSearchParams) return new URLSearchParams(search)
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
}

function splitValues(value: string | null): string[] {
  return (value || '').split(',').map((item) => item.trim()).filter(Boolean)
}

function setOrDelete(params: URLSearchParams, name: string, value: string | null): void {
  if (value) params.set(name, value)
  else params.delete(name)
}
