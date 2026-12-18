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

export interface ParsedQuestionBankQuery extends QuestionBankFilters {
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
  while (aliases[resolved] && !visited.has(resolved)) {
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
    questionId
  }
}

export function serializeQuestionBankQuery(
  search: string | URLSearchParams,
  filters: QuestionBankFilters
): URLSearchParams {
  const params = toSearchParams(search)
  setOrDelete(params, 'role', filters.roles?.length ? filters.roles.join(',') : null)
  setOrDelete(params, 'company', filters.company || null)
  setOrDelete(params, 'topic', filters.topic || null)
  setOrDelete(params, 'tag', filters.tag || null)
  setOrDelete(params, 'tagSlug', filters.tagSlug || null)
  setOrDelete(params, 'q', filters.query?.trim() || null)
  setOrDelete(params, 'cluster', filters.cluster || null)
  params.delete('hardware_module')
  for (const module of filters.hardwareModules || []) params.append('hardware_module', module)
  return params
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

export function filterQuestions<T extends QuestionIndexItem>(
  questions: T[],
  filters: QuestionBankFilters
): T[] {
  const keyword = filters.query?.trim().toLocaleLowerCase() || ''
  const roles = filters.roles || []
  const modules = filters.hardwareModules || []

  return questions.filter((question) => {
    const matchesText = !keyword || [
      question.question,
      ...question.roles,
      ...question.companies,
      question.topic,
      ...question.tags,
      ...question.tagSlugs
    ].join(' ').toLocaleLowerCase().includes(keyword)
    const matchesTag = (!filters.tag || question.tags.includes(filters.tag) || question.tagSlugs.includes(filters.tag)) &&
      (!filters.tagSlug || question.tagSlugs.includes(filters.tagSlug))
    return matchesText &&
      (!roles.length || roles.some((role) => question.roles.includes(role as QuestionRole))) &&
      (!filters.company || question.companies.includes(filters.company)) &&
      (!filters.topic || question.topic === filters.topic) &&
      matchesTag &&
      (!filters.cluster || question.cluster === filters.cluster) &&
      (!modules.length || modules.some((module) => question.hardware_modules.includes(module)))
  })
}

export function migrateQuestionRatings(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  aliases: Record<string, string>,
  validQuestionIds: ReadonlySet<string>
): Record<string, QuestionRating> {
  const saved = storage.getItem('question-bank-ratings')
  if (saved === null) return {}

  let parsed: unknown
  try {
    parsed = JSON.parse(saved)
  } catch (error) {
    throw new Error('question-bank-ratings contains invalid JSON', { cause: error })
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('question-bank-ratings must be an object')
  }

  const ratings = { ...(parsed as Record<string, unknown>) }
  let changed = false
  for (const [retiredId, targetId] of Object.entries(aliases)) {
    if (!Object.hasOwn(ratings, retiredId)) continue
    const targetHasRating = Object.hasOwn(ratings, targetId) && isQuestionRating(ratings[targetId])
    if (!targetHasRating && isQuestionRating(ratings[retiredId])) {
      ratings[targetId] = ratings[retiredId]
    }
    delete ratings[retiredId]
    changed = true
  }

  const validRatings = Object.fromEntries(
    Object.entries(ratings).filter(([id, value]) => validQuestionIds.has(id) && isQuestionRating(value))
  ) as Record<string, QuestionRating>
  const serialized = JSON.stringify(validRatings)
  if (changed || serialized !== saved) storage.setItem('question-bank-ratings', serialized)
  return validRatings
}

export { extractAnswerPoints }

function validateIndex(value: QuestionBankIndex): QuestionBankIndex {
  if (value.version !== 1 || value.schemaVersion !== 2 || !Array.isArray(value.questions) ||
    !value.aliases || !value.stats) {
    throw new Error('Invalid question-bank index payload')
  }
  return value
}

function validateProbes(value: InterviewProbes): InterviewProbes {
  if (value.version !== 1 || value.schemaVersion !== 2 || !Array.isArray(value.probes)) {
    throw new Error('Invalid interview probes payload')
  }
  return value
}

function validateDetails(value: QuestionDetailShard): QuestionDetailShard {
  if (value.version !== 1 || value.schemaVersion !== 2 || !value.questions ||
    typeof value.questions !== 'object' || Array.isArray(value.questions)) {
    throw new Error('Invalid question detail shard')
  }
  return value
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
