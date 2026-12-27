import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch, type InjectionKey } from 'vue'
import { useQuestionNavigation } from './useQuestionNavigation'
import { useQuestionSearch } from './useQuestionSearch'
import { useQuestionRatings } from './useQuestionRatings'
import { questionBankClient } from '../lib/question-bank-data'
import {
  QUESTION_ROLE_KEYS,
  type QuestionBankFilters,
  type QuestionBankIndex,
  type QuestionIndexItem,
  type QuestionRole
} from '../lib/question-bank-client'

type QuestionBankStats = QuestionBankIndex['stats']

export type QuestionBankContext = ReturnType<typeof useQuestionBank>
export const QUESTION_BANK_KEY: InjectionKey<QuestionBankContext> = Symbol('question-bank')

// VitePress 在 popstate 时会从 lean 页面模块切换到完整页面模块并重建页面组件，
// 展开状态属于同一会话内的浏览习惯，写入 sessionStorage 避免随重建丢失。
const EXPANDED_STORAGE_KEY = 'question-bank-expanded'

function readExpandedState(): { tags: boolean; topics: boolean } {
  if (typeof window === 'undefined') return { tags: false, topics: false }
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(EXPANDED_STORAGE_KEY) || 'null') as unknown
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { tags: false, topics: false }
    const value = saved as Record<string, unknown>
    return { tags: value.tags === true, topics: value.topics === true }
  } catch {
    return { tags: false, topics: false }
  }
}

function saveExpandedState(tags: boolean, topics: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify({ tags, topics }))
  } catch {
    // 隐私模式或存储已满时忽略，展开状态仅影响当前页面实例。
  }
}

export function useQuestionBank() {
  // 索引加载后只整体替换，筛选和评分都不会修改原题。
  const questions = shallowRef<QuestionIndexItem[]>([])
  const aliases = shallowRef<Record<string, string>>({})
  const stats = shallowRef<QuestionBankStats | null>(null)
  const query = ref('')
  const roles = ref<QuestionRole[]>([])
  const company = ref<string | null>(null)
  const topic = ref<string | null>(null)
  const tag = ref<string | null>(null)
  const tagSlug = ref<string | null>(null)
  const cluster = ref<string | null>(null)
  const hardwareModules = ref<string[]>([])
  const loading = ref(true)
  const message = ref('')
  const expandedState = readExpandedState()
  const tagsExpanded = ref(expandedState.tags)
  const topicsExpanded = ref(expandedState.topics)
  const { ids, restoreSearch, scheduleSearch, startWorker } = useQuestionSearch(questions, currentFilters)
  let disposed = false

  const lookup = computed(() => new Map(questions.value.map((question) => [question.id, question])))
  const items = computed(() => ids.value
    .map((id) => lookup.value.get(id))
    .filter((question): question is QuestionIndexItem => Boolean(question)))
  const { startNavigation, ...navigation } = useQuestionNavigation({
    items, roles, aliases, currentFilters, restoreFilters, restoreSearch, scheduleSearch,
    getQuestion: (id) => lookup.value.get(id)
  })
  const { ratings, ratingError, ratingLoadError, loadRatings, rate } =
    useQuestionRatings(questions, aliases, navigation.active)

  const companies = computed(() => stats.value?.companies.map((entry) => entry.name)
    || [...new Set(questions.value.flatMap((question) => question.companies))])
  const topics = computed(() => stats.value?.topics.map((entry) => entry.name)
    || [...new Set(questions.value.flatMap((question) => question.topic))])
  const baseVisibleTopics = computed(() => topicsExpanded.value ? topics.value : topics.value.slice(0, 4))
  const visibleTopics = computed(() => {
    const base = baseVisibleTopics.value
    if (topic.value && !base.includes(topic.value)) return [...base, topic.value]
    return base
  })
  const remainingTopicCount = computed(() => Math.max(
    0,
    topics.value.length - (topic.value && !topics.value.slice(0, 4).includes(topic.value) ? 5 : 4)
  ))

  const tagFrequency = (source: QuestionIndexItem[]) => {
    const counts = new Map<string, number>()
    source.forEach((question) => question.tags.forEach((value) => {
      counts.set(value, (counts.get(value) || 0) + 1)
    }))
    return counts
  }
  const sortTags = (counts: Map<string, number>) => [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([value]) => value)
  const allTags = computed(() => sortTags(tagFrequency(questions.value)))
  const upstreamQuestions = computed(() => questions.value.filter((question) =>
    (!roles.value.length || roles.value.some((role) => question.roles.includes(role))) &&
    (!company.value || question.companies.includes(company.value)) &&
    (!topic.value || question.topic === topic.value)
  ))
  const upstreamCounts = computed(() => tagFrequency(upstreamQuestions.value))
  const availableTagCounts = computed(() => {
    const counts = upstreamCounts.value
    if (!tag.value || counts.has(tag.value)) return counts
    return new Map(counts).set(tag.value, 0)
  })
  const availableTags = computed(() => sortTags(availableTagCounts.value))
  const availableTagSet = computed(() => new Set(upstreamCounts.value.keys()))
  const activeTagLabel = computed(() => tag.value || (
    tagSlug.value ? resolveTagLabel(tagSlug.value) || tagSlug.value : null
  ))
  const collapsedTags = computed(() => availableTags.value.slice(0, 6))
  const visibleTags = computed(() => {
    if (tagsExpanded.value) return availableTags.value
    const base = collapsedTags.value
    if (activeTagLabel.value && availableTags.value.includes(activeTagLabel.value) && !base.includes(activeTagLabel.value)) {
      return [...base, activeTagLabel.value]
    }
    return base
  })
  const remainingTagCount = computed(() => Math.max(
    0,
    availableTags.value.length - (
      activeTagLabel.value && availableTags.value.includes(activeTagLabel.value) && !collapsedTags.value.includes(activeTagLabel.value)
        ? collapsedTags.value.length + 1
        : collapsedTags.value.length
    )
  ))
  const totalTags = computed(() => allTags.value.length)

  const activeFilterRoles = computed(() => roles.value)
  const activeFilterQuery = computed(() => query.value.trim())
  const hasActiveFilters = computed(() => Boolean(
    activeFilterQuery.value ||
    roles.value.length ||
    company.value ||
    topic.value ||
    tag.value ||
    tagSlug.value ||
    cluster.value ||
    hardwareModules.value.length
  ))
  const reviewedCount = computed(() => items.value.filter((question) => ratings.value[question.id]).length)
  const totalReviewedCount = computed(() => questions.value.filter((question) => ratings.value[question.id]).length)

  function currentFilters(): QuestionBankFilters {
    return {
      roles: [...roles.value],
      company: company.value,
      topic: topic.value,
      tag: tag.value,
      tagSlug: tagSlug.value,
      query: query.value.trim() || null,
      cluster: cluster.value,
      hardwareModules: [...hardwareModules.value]
    }
  }

  function toggle(role: QuestionRole) {
    const next = roles.value.includes(role)
      ? roles.value.filter((value) => value !== role)
      : [...roles.value, role]
    roles.value = next.length === QUESTION_ROLE_KEYS.length ? [] : next
  }
  function selectAllRoles() { roles.value = [] }
  function toggleCompany(name: string) { company.value = company.value === name ? null : name }
  function selectAllCompany() { company.value = null }
  function toggleTopic(name: string) { topic.value = topic.value === name ? null : name }
  function selectAllTopic() { topic.value = null }
  function toggleTag(name: string) {
    tag.value = tag.value === name ? null : name
    tagSlug.value = null
  }
  function selectAllTag() {
    tag.value = null
    tagSlug.value = null
  }

  function normalizeRoles(values: string[]): QuestionRole[] {
    const next = [...new Set(values.filter((value): value is QuestionRole =>
      QUESTION_ROLE_KEYS.includes(value as QuestionRole)
    ))]
    return next.length === QUESTION_ROLE_KEYS.length ? [] : next
  }

  function resolveTagLabel(slug: string): string | null {
    const fromStats = stats.value?.tags.find((entry) => entry.slug === slug)?.label
    if (fromStats) return fromStats
    const question = questions.value.find((item) => item.tagSlugs.includes(slug))
    if (!question) return null
    const index = question.tagSlugs.indexOf(slug)
    return question.tags[index] || slug
  }

  function restoreFilters(parsed: QuestionBankFilters) {
    roles.value = normalizeRoles(parsed.roles || [])
    company.value = parsed.company || null
    topic.value = parsed.topic || null
    tagSlug.value = parsed.tagSlug || null
    const label = tagSlug.value ? resolveTagLabel(tagSlug.value) : null
    tag.value = label || parsed.tag || null
    query.value = parsed.query || ''
    cluster.value = parsed.cluster || null
    hardwareModules.value = [...(parsed.hardwareModules || [])]
    // 在恢复结果和页码前移除不属于当前岗位、公司或专题的标签。
    pruneTags()
  }

  function clear() {
    query.value = ''
    roles.value = []
    company.value = null
    topic.value = null
    tag.value = null
    tagSlug.value = null
    cluster.value = null
    hardwareModules.value = []
  }

  function pruneTags() {
    if (!questions.value.length) return
    if (tag.value && !availableTagSet.value.has(tag.value)) tag.value = null
    const slug = tagSlug.value
    if (slug && !upstreamQuestions.value.some(question => question.tagSlugs.includes(slug))) tagSlug.value = null
  }

  watch([roles, company, topic, questions], pruneTags)

  watch([tagsExpanded, topicsExpanded], ([tags, topics]) => {
    saveExpandedState(tags, topics)
  })

  onMounted(async () => {
    try {
      const index = await questionBankClient.loadIndex()
      if (disposed) return
      questions.value = index.questions
      aliases.value = index.aliases
      stats.value = index.stats
      loadRatings()
      startNavigation()
      if (disposed) return
      startWorker()
      loading.value = false
    } catch (error) {
      if (disposed) return
      console.error('Failed to load question bank', error)
      loading.value = false
      message.value = '题库数据加载失败，请刷新页面重试。'
    }
  })

  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    questions,
    stats,
    companies,
    topics,
    query,
    roles,
    company,
    topic,
    tag,
    tagSlug,
    cluster,
    hardwareModules,
    loading,
    message,
    ...navigation,
    items,
    ratings,
    ratingError,
    ratingLoadError,
    tagsExpanded,
    topicsExpanded,
    baseVisibleTopics,
    visibleTopics,
    remainingTopicCount,
    allTags,
    availableTagCounts,
    availableTags,
    availableTagSet,
    visibleTags,
    remainingTagCount,
    totalTags,
    activeFilterRoles,
    activeFilterQuery,
    activeTagLabel,
    hasActiveFilters,
    reviewedCount,
    totalReviewedCount,
    toggle,
    selectAllRoles,
    toggleCompany,
    selectAllCompany,
    toggleTopic,
    selectAllTopic,
    toggleTag,
    selectAllTag,
    clear,
    rate
  }
}
