import { extractAnswerPoints } from './question-bank-markdown.mjs'

export type QuestionRole = 'hardware' | 'embedded-linux' | 'embedded-mcu' | 'fpga'
export type QuestionRating = 'mastered' | 'uncertain' | 'review'
export type SourceClassification = 'GENERAL' | 'GENERALIZABLE' | 'PROJECT' | 'BEHAVIORAL'

export const QUESTION_ROLE_LABELS: Record<QuestionRole, string> = {
  hardware: '硬件工程师',
  'embedded-linux': '嵌入式 Linux',
  'embedded-mcu': '嵌入式 MCU',
  fpga: 'FPGA 工程师'
}
export const QUESTION_ROLE_KEYS = Object.keys(QUESTION_ROLE_LABELS) as QuestionRole[]
export const RATING_LABELS: Record<QuestionRating, string> = {
  mastered: '已掌握',
  uncertain: '还模糊',
  review: '需要复习'
}
export const CLASSIFICATION_LABELS: Record<SourceClassification, string> = {
  GENERAL: '通用技术题',
  GENERALIZABLE: '项目题提炼',
  PROJECT: '项目追问题',
  BEHAVIORAL: '经历与行为题'
}
export const DEFAULT_QUESTION_PAGE_SIZE = 12
export const MAX_QUESTION_PAGE_SIZE = 100

export interface QuestionSource {
  rawQuestion: string
  classification: SourceClassification
  company: string
  role: string
  rounds: string[]
  year: number | null
  location: string | null
  platform: string
  url: string | null
  author: string
  sourceType: string
  transcription: string
  questionBankIds: string[]
  probeIds: string[]
}

export interface QuestionIndexItem {
  id: string
  question: string
  roles: QuestionRole[]
  companies: string[]
  topic: string
  tags: string[]
  tagSlugs: string[]
  answerViews: QuestionRole[]
  sources: QuestionSource[]
  hardware_modules: string[]
  design_stages: string[]
  interview_role: string
  depth: string
  cluster: string | null
  aliases: string[]
  shard: number
}

export interface QuestionBankIndex {
  version: 1
  schemaVersion: 2
  contentVersion: string
  questions: QuestionIndexItem[]
  aliases: Record<string, string>
  stats: {
    totalQuestions: number
    companies: { name: string; count: number }[]
    roles: { name: string; count: number }[]
    topics: { name: string; count: number }[]
    tags: { slug: string; label: string; count: number }[]
    hardwareModules: { slug: string; count: number }[]
    clusters: { slug: string; count: number }[]
  }
}

export interface InterviewProbe {
  id: string
  prompt: string
  hardware_modules: string[]
  topics?: string[]
  roles: QuestionRole[]
  required_evidence: string[]
  followups: string[]
  tags?: string[]
}

export interface InterviewProbes {
  version: 1
  schemaVersion: 2
  probes: InterviewProbe[]
}

export interface QuestionDetail {
  answers: Record<QuestionRole, string>
  answerPoints: Record<QuestionRole, string[]>
  hardware_modules: string[]
  design_stages: string[]
  interview_role: string
  depth: string
  cluster: string | null
  aliases: string[]
}

export interface QuestionDetailShard {
  version: 1
  schemaVersion: 2
  contentVersion: string
  questions: Record<string, QuestionDetail>
}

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

export interface QuestionBankLoaders {
  loadIndex: () => Promise<QuestionBankIndex> | QuestionBankIndex
  loadProbes: () => Promise<InterviewProbes> | InterviewProbes
  loadDetails: (shard: number) => Promise<QuestionDetailShard> | QuestionDetailShard
}

export interface QuestionBankClient {
  loadIndex: () => Promise<QuestionBankIndex>
  loadProbes: () => Promise<InterviewProbes>
  loadDetails: (shard: number) => Promise<QuestionDetailShard>
}

export function createQuestionBankClient(loaders: QuestionBankLoaders): QuestionBankClient {
  let indexCache: Promise<QuestionBankIndex> | undefined
  let probesCache: Promise<InterviewProbes> | undefined
  const detailCache = new Map<number, Promise<QuestionDetailShard>>()

  return {
    loadIndex() {
      if (!indexCache) {
        indexCache = Promise.resolve()
          .then(loaders.loadIndex)
          .then(validateIndex)
          .catch((error: unknown) => {
            indexCache = undefined
            throw error
          })
      }
      return indexCache
    },
    loadProbes() {
      if (!probesCache) {
        probesCache = Promise.resolve()
          .then(loaders.loadProbes)
          .then(validateProbes)
          .catch((error: unknown) => {
            probesCache = undefined
            throw error
          })
      }
      return probesCache
    },
    loadDetails(shard) {
      if (!Number.isInteger(shard) || shard < 0) {
        return Promise.reject(new Error(`Invalid question detail shard: ${shard}`))
      }
      let cached = detailCache.get(shard)
      if (!cached) {
        cached = Promise.resolve()
          .then(() => loaders.loadDetails(shard))
          .then(validateDetails)
          .catch((error: unknown) => {
            detailCache.delete(shard)
            throw error
          })
        detailCache.set(shard, cached)
      }
      return cached
    }
  }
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

export function parseQuestionBankQuery(
  search: string | URLSearchParams,
  aliases: Record<string, string> = {}
): ParsedQuestionBankQuery {
  const params = toSearchParams(search)
  const rawQuestionId = params.get('question')
  const questionId = rawQuestionId ? resolveQuestionId(rawQuestionId, aliases) : null

  return {
    roles: splitValues(params.get('role')),
    company: params.get('company'),
    topic: params.get('topic'),
    tag: params.get('tag'),
    tagSlug: params.get('tagSlug'),
    query: params.get('q'),
    cluster: params.get('cluster'),
    hardwareModules: params.getAll('hardware_module').flatMap(splitValues),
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

export interface QuestionFilterFields {
  roles: readonly string[]
  companies: readonly string[]
  topic: string
  tags: readonly string[]
  tagSlugs: readonly string[]
  cluster: string | null
  hardware_modules: readonly string[]
}

export interface QuestionSearchFields {
  question: string
  roles: readonly string[]
  companies: readonly string[]
  topic: string
  tags: readonly string[]
  tagSlugs: readonly string[]
  hardware_modules: readonly string[]
}

export type QuestionMatchFields = QuestionFilterFields & QuestionSearchFields

export function matchesQuestionFilters(
  question: QuestionFilterFields,
  filters: QuestionBankFilters
): boolean {
  const roles = filters.roles || []
  const modules = filters.hardwareModules || []
  const matchesTag = (!filters.tag || question.tags.includes(filters.tag)) &&
    (!filters.tagSlug || question.tagSlugs.includes(filters.tagSlug))
  return (!roles.length || roles.some((role) => question.roles.includes(role))) &&
    (!filters.company || question.companies.includes(filters.company)) &&
    (!filters.topic || question.topic === filters.topic) &&
    matchesTag &&
    (!filters.cluster || question.cluster === filters.cluster) &&
    (!modules.length || modules.some((module) => question.hardware_modules.includes(module)))
}

export function questionSearchText(question: QuestionSearchFields): string {
  return normalizeSearchText([
    question.question,
    ...roleSearchTerms(question.roles),
    ...question.companies,
    question.topic,
    ...question.tags,
    ...question.tagSlugs,
    ...question.hardware_modules
  ].join(' '))
}

export function questionSearchTerms(keyword: string): string[] {
  return normalizeSearchText(keyword).split(/\s+/).filter(Boolean)
}

export function matchesSearchTerms(text: string, terms: readonly string[]): boolean {
  return terms.every((term) => text.includes(term))
}

export function matchesQuestionKeyword(question: QuestionSearchFields, keyword: string): boolean {
  const terms = questionSearchTerms(keyword)
  return !terms.length || matchesSearchTerms(questionSearchText(question), terms)
}

export function matchesQuestion(
  question: QuestionMatchFields,
  filters: QuestionBankFilters
): boolean {
  return matchesQuestionFilters(question, filters) &&
    matchesQuestionKeyword(question, filters.query || '')
}

export function filterQuestions<T extends QuestionIndexItem>(
  questions: T[],
  filters: QuestionBankFilters
): T[] {
  const terms = questionSearchTerms(filters.query || '')
  return questions.filter((question) =>
    matchesQuestionFilters(question, filters) &&
    (!terms.length || matchesSearchTerms(questionSearchText(question), terms))
  )
}

export function withQuestionDrawerState(
  state: unknown,
  open: boolean,
  mode: 'push' | 'replace'
): Record<string, unknown> {
  const next = isObjectRecord(state) ? { ...state } : {}
  if (!open) {
    delete next.questionBankDrawer
    return next
  }
  if (mode === 'push') next.questionBankDrawer = true
  return next
}

export const QUESTION_RATINGS_KEY = 'question-bank-ratings'

export function readQuestionRatings(
  storage: Pick<Storage, 'getItem'>,
  aliases: Record<string, string>,
  validQuestionIds: ReadonlySet<string>
): Record<string, QuestionRating> {
  const { ratings } = loadQuestionRatings(storage, aliases)
  return currentQuestionRatings(ratings, validQuestionIds)
}

export function migrateQuestionRatings(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  aliases: Record<string, string>,
  validQuestionIds: ReadonlySet<string>
): Record<string, QuestionRating> {
  return updateQuestionRatings(storage, aliases, validQuestionIds)
}

export function saveQuestionRating(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  aliases: Record<string, string>,
  validQuestionIds: ReadonlySet<string>,
  id: string,
  value: QuestionRating
): Record<string, QuestionRating> {
  const targetId = resolveQuestionId(id, aliases)
  if (!validQuestionIds.has(targetId) || !isQuestionRating(value)) {
    throw new Error('Invalid question ID or rating')
  }
  return updateQuestionRatings(storage, aliases, validQuestionIds, { id: targetId, value })
}

function updateQuestionRatings(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  aliases: Record<string, string>,
  validQuestionIds: ReadonlySet<string>,
  update?: { id: string, value: QuestionRating }
): Record<string, QuestionRating> {
  // 每次从存储重读，避免用当前页面的旧快照覆盖其他标签页的评分。
  const { saved, ratings } = loadQuestionRatings(storage, aliases)
  if (update) ratings.set(update.id, update.value)
  // 旧版题库只限制展示范围，写回时保留新版题目的评分。
  const serialized = JSON.stringify(Object.fromEntries(ratings))
  if (serialized !== saved) storage.setItem(QUESTION_RATINGS_KEY, serialized)
  return currentQuestionRatings(ratings, validQuestionIds)
}

function loadQuestionRatings(storage: Pick<Storage, 'getItem'>, aliases: Record<string, string>) {
  const saved = storage.getItem(QUESTION_RATINGS_KEY) ?? '{}'

  let parsed: unknown
  try {
    parsed = JSON.parse(saved)
  } catch (error) {
    throw new Error('question-bank-ratings contains invalid JSON', { cause: error })
  }
  if (!isObjectRecord(parsed)) {
    throw new Error('question-bank-ratings must be an object')
  }

  const ratings = new Map<string, QuestionRating>()
  for (const [id, value] of Object.entries(parsed)) {
    if (!isQuestionRating(value)) throw new Error('question-bank-ratings contains invalid rating')
    ratings.set(id, value)
  }
  for (const [retiredId, value] of ratings) {
    if (!Object.hasOwn(aliases, retiredId)) continue
    const targetId = resolveQuestionId(retiredId, aliases)
    if (targetId === retiredId) continue
    if (!ratings.has(targetId)) ratings.set(targetId, value)
    ratings.delete(retiredId)
  }

  return { saved, ratings }
}

function currentQuestionRatings(
  ratings: ReadonlyMap<string, QuestionRating>,
  validQuestionIds: ReadonlySet<string>
) {
  return Object.fromEntries([...ratings].filter(([id]) => validQuestionIds.has(id)))
}

export { extractAnswerPoints }

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeSearchText(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase()
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isQuestionRole(value: unknown): value is QuestionRole {
  return typeof value === 'string' && QUESTION_ROLE_KEYS.includes(value as QuestionRole)
}

function isRoleArray(value: unknown): value is QuestionRole[] {
  return Array.isArray(value) && value.every(isQuestionRole)
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isQuestionSource(value: unknown): value is QuestionSource {
  if (!isObjectRecord(value)) return false
  return typeof value.rawQuestion === 'string' &&
    typeof value.classification === 'string' &&
    typeof value.company === 'string' &&
    typeof value.role === 'string' &&
    isStringArray(value.rounds) &&
    (value.year === null || typeof value.year === 'number') &&
    isNullableString(value.location) &&
    typeof value.platform === 'string' &&
    isNullableString(value.url) &&
    typeof value.author === 'string' &&
    typeof value.sourceType === 'string' &&
    typeof value.transcription === 'string' &&
    isStringArray(value.questionBankIds) &&
    isStringArray(value.probeIds)
}

function isIndexQuestion(value: unknown): value is QuestionIndexItem {
  if (!isObjectRecord(value)) return false
  return typeof value.id === 'string' &&
    typeof value.question === 'string' &&
    isRoleArray(value.roles) &&
    isStringArray(value.companies) &&
    typeof value.topic === 'string' &&
    isStringArray(value.tags) &&
    isStringArray(value.tagSlugs) &&
    isRoleArray(value.answerViews) &&
    Array.isArray(value.sources) && value.sources.every(isQuestionSource) &&
    isStringArray(value.hardware_modules) &&
    isStringArray(value.design_stages) &&
    typeof value.interview_role === 'string' &&
    typeof value.depth === 'string' &&
    isNullableString(value.cluster) &&
    isStringArray(value.aliases) &&
    Number.isInteger(value.shard) && (value.shard as number) >= 0
}

function isQuestionBankStats(value: unknown): value is QuestionBankIndex['stats'] {
  if (!isObjectRecord(value)) return false
  const isNamedCounts = (entries: unknown) => Array.isArray(entries) && entries.every((entry) =>
    isObjectRecord(entry) && typeof entry.name === 'string' && typeof entry.count === 'number'
  )
  const isSlugCounts = (entries: unknown) => Array.isArray(entries) && entries.every((entry) =>
    isObjectRecord(entry) && typeof entry.slug === 'string' && typeof entry.count === 'number'
  )
  return typeof value.totalQuestions === 'number' &&
    isNamedCounts(value.companies) &&
    isNamedCounts(value.roles) &&
    isNamedCounts(value.topics) &&
    Array.isArray(value.tags) && value.tags.every((entry) =>
      isObjectRecord(entry) && typeof entry.slug === 'string' &&
      typeof entry.label === 'string' && typeof entry.count === 'number'
    ) &&
    isSlugCounts(value.hardwareModules) &&
    isSlugCounts(value.clusters)
}

function isInterviewProbe(value: unknown): value is InterviewProbe {
  if (!isObjectRecord(value)) return false
  return typeof value.id === 'string' &&
    typeof value.prompt === 'string' &&
    isStringArray(value.hardware_modules) &&
    isRoleArray(value.roles) &&
    isStringArray(value.required_evidence) &&
    isStringArray(value.followups) &&
    (value.topics === undefined || isStringArray(value.topics)) &&
    (value.tags === undefined || isStringArray(value.tags))
}

function isQuestionDetail(value: unknown): value is QuestionDetail {
  if (!isObjectRecord(value)) return false
  const answers = value.answers
  const answerPoints = value.answerPoints
  if (!isObjectRecord(answers) || !isObjectRecord(answerPoints)) return false
  const answerRoles = Object.keys(answers)
  const pointRoles = Object.keys(answerPoints)
  if (answerRoles.length !== pointRoles.length ||
    answerRoles.some((role) => !Object.hasOwn(answerPoints, role))) return false
  return answerRoles.every((role) => isQuestionRole(role) &&
    typeof answers[role] === 'string' &&
    isStringArray(answerPoints[role])) &&
    isStringArray(value.hardware_modules) &&
    isStringArray(value.design_stages) &&
    typeof value.interview_role === 'string' &&
    typeof value.depth === 'string' &&
    isNullableString(value.cluster) &&
    isStringArray(value.aliases)
}

function roleSearchTerms(roles: readonly string[]): string[] {
  return roles.flatMap((role) => {
    const label = (QUESTION_ROLE_LABELS as Record<string, string>)[role]
    return label && label !== role ? [role, label] : [role]
  })
}

function validateIndex(value: unknown): QuestionBankIndex {
  if (!isObjectRecord(value) || value.version !== 1 || value.schemaVersion !== 2 ||
    typeof value.contentVersion !== 'string' || !value.contentVersion.trim()) {
    throw new Error('Invalid question-bank index payload')
  }
  const questions = value.questions
  if (!Array.isArray(questions) || !questions.every(isIndexQuestion) ||
    !isObjectRecord(value.aliases) ||
    !Object.values(value.aliases).every((alias) => typeof alias === 'string') ||
    !isQuestionBankStats(value.stats) ||
    value.stats.totalQuestions !== questions.length ||
    new Set(questions.map((question) => question.id)).size !== questions.length) {
    throw new Error('Invalid question-bank index payload')
  }
  return value as unknown as QuestionBankIndex
}

function validateProbes(value: unknown): InterviewProbes {
  if (!isObjectRecord(value) || value.version !== 1 || value.schemaVersion !== 2 ||
    !Array.isArray(value.probes) || !value.probes.every(isInterviewProbe)) {
    throw new Error('Invalid interview probes payload')
  }
  return value as unknown as InterviewProbes
}

function validateDetails(value: unknown): QuestionDetailShard {
  if (!isObjectRecord(value) || value.version !== 1 || value.schemaVersion !== 2 ||
    typeof value.contentVersion !== 'string' || !value.contentVersion.trim() ||
    !isObjectRecord(value.questions) ||
    !Object.values(value.questions).every(isQuestionDetail)) {
    throw new Error('Invalid question detail shard')
  }
  return value as unknown as QuestionDetailShard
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

function isQuestionRating(value: unknown): value is QuestionRating {
  return value === 'mastered' || value === 'uncertain' || value === 'review'
}
