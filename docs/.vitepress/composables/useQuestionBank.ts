import { computed, nextTick, onMounted, onUnmounted, ref, watch, type InjectionKey } from 'vue'
import { questionBankClient } from '../lib/question-bank-data'
import {
  DEFAULT_QUESTION_PAGE_SIZE,
  QUESTION_ROLE_KEYS,
  QUESTION_ROLE_LABELS,
  filterQuestions,
  migrateQuestionRatings,
  normalizeQuestionPage,
  normalizeQuestionPageSize,
  normalizeQuestionQuery,
  parseQuestionBankQuery,
  serializeQuestionBankQuery,
  withQuestionDrawerState,
  type QuestionBankFilters,
  type QuestionBankIndex,
  type QuestionDetail,
  type QuestionIndexItem,
  type QuestionRating,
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

function filterSnapshot(filters: QuestionBankFilters): string {
  return JSON.stringify([
    filters.query || '',
    filters.roles,
    filters.company || '',
    filters.topic || '',
    filters.tag || '',
    filters.tagSlug || '',
    filters.cluster || '',
    filters.hardwareModules || []
  ])
}

export function useQuestionBank() {
  const questions = ref<QuestionIndexItem[]>([])
  const aliases = ref<Record<string, string>>({})
  const stats = ref<QuestionBankStats | null>(null)
  const ids = ref<string[]>([])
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
  const active = ref<QuestionIndexItem | null>(null)
  const detail = ref<QuestionDetail | null>(null)
  const answerShown = ref(false)
  const answerLoading = ref(false)
  const answerError = ref('')
  const view = ref<QuestionRole | null>(null)
  const page = ref(1)
  const pageSize = ref(DEFAULT_QUESTION_PAGE_SIZE)
  const expandedState = readExpandedState()
  const tagsExpanded = ref(expandedState.tags)
  const topicsExpanded = ref(expandedState.topics)
  const ratings = ref<Record<string, QuestionRating>>({})

  const opener = ref<HTMLElement | null>(null)
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0
  let applyingUrl = false

  const lookup = computed(() => new Map(questions.value.map((question) => [question.id, question])))
  const items = computed(() => ids.value
    .map((id) => lookup.value.get(id))
    .filter((question): question is QuestionIndexItem => Boolean(question)))
  const normalizedPageSize = computed(() => Math.min(100, Math.max(1, Number(pageSize.value) || DEFAULT_QUESTION_PAGE_SIZE)))
  const pageCount = computed(() => Math.max(1, Math.ceil(items.value.length / normalizedPageSize.value)))
  const pagedItems = computed(() => items.value.slice(
    (page.value - 1) * normalizedPageSize.value,
    page.value * normalizedPageSize.value
  ))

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
  const availableTagCounts = computed(() => {
    const counts = tagFrequency(upstreamQuestions.value)
    if (tag.value && !counts.has(tag.value)) counts.set(tag.value, 0)
    return counts
  })
  const availableTags = computed(() => sortTags(availableTagCounts.value))
  const availableTagSet = computed(() => new Set(tagFrequency(upstreamQuestions.value).keys()))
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
  const views = computed(() => active.value?.answerViews || [])
  const reviewedCount = computed(() => items.value.filter((question) => ratings.value[question.id]).length)
  const totalReviewedCount = computed(() => questions.value.filter((question) => ratings.value[question.id]).length)
  const activeIndex = computed(() => active.value
    ? items.value.findIndex((question) => question.id === active.value?.id)
    : -1)
  const activeAnswer = computed(() => {
    if (!detail.value || !active.value) return ''
    const role = view.value || views.value[0]
    return role ? detail.value.answers[role] || '' : ''
  })
  const activeAnswerPoints = computed(() => {
    if (!detail.value || !active.value) return []
    const role = view.value || views.value[0]
    return role ? detail.value.answerPoints[role] || [] : []
  })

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

  function search() {
    if (!worker) {
      ids.value = filterQuestions(questions.value, currentFilters()).map((question) => question.id)
      return
    }
    worker.postMessage({
      type: 'search',
      requestId: ++request,
      ...currentFilters()
    })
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

  function applyQuestionFromUrl(questionId: string | null) {
    const question = questionId ? lookup.value.get(questionId) : null
    if (question && active.value?.id !== question.id) activate(question)
    if (!question && active.value) deactivate()
  }

  function applyUrlState() {
    if (typeof window === 'undefined' || !questions.value.length) return
    const normalized = normalizeQuestionQuery(window.location.search, aliases.value)
    if (normalized.changed) {
      const url = new URL(window.location.href)
      url.search = normalized.params.toString()
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }
    const parsed = parseQuestionBankQuery(normalized.params, aliases.value)
    const previousFilters = filterSnapshot(currentFilters())
    applyingUrl = true
    roles.value = normalizeRoles(parsed.roles || [])
    company.value = parsed.company || null
    topic.value = parsed.topic || null
    tag.value = parsed.tag || null
    tagSlug.value = parsed.tagSlug || null
    if (tagSlug.value) {
      const label = resolveTagLabel(tagSlug.value)
      if (label) tag.value = label
    }
    query.value = parsed.query || ''
    cluster.value = parsed.cluster || null
    hardwareModules.value = [...(parsed.hardwareModules || [])]
    pageSize.value = normalizeQuestionPageSize(parsed.pageSize) ?? DEFAULT_QUESTION_PAGE_SIZE
    page.value = Math.min(
      normalizeQuestionPage(parsed.page) ?? 1,
      Math.max(1, pageCount.value)
    )
    applyQuestionFromUrl(parsed.questionId)
    // 必须在所有响应式赋值之后再注册：nextTick 回调要排在本轮 watcher 队列之后，
    // 否则守卫会被提前清除，watcher 仍会把页码重置回第 1 页。
    nextTick(() => { applyingUrl = false })
    if (filterSnapshot(currentFilters()) !== previousFilters) search()
    syncUrl()
  }

  function syncUrl() {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    const params = serializeQuestionBankQuery(url.search, {
      ...currentFilters(),
      page: page.value,
      pageSize: pageSize.value
    })
    url.search = params.toString()
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    window.dispatchEvent(new CustomEvent('question-bank-filter-change'))
  }

  function scrollToQuestionList(behavior: ScrollBehavior = 'smooth') {
    if (typeof window === 'undefined') return
    nextTick(() => {
      const target = document.querySelector('.bank .count')
      if (!target) return
      const navHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 64
      const top = target.getBoundingClientRect().top + window.scrollY - navHeight - 16
      window.scrollTo({ top: Math.max(0, top), behavior })
    })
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
    syncUrl()
  }

  function activate(question: QuestionIndexItem) {
    active.value = question
    detail.value = null
    answerError.value = ''
    answerShown.value = false
    view.value = roles.value.find((role) => question.answerViews.includes(role)) || question.answerViews[0] || null
  }

  function setQuestionUrl(id: string | null, mode: 'push' | 'replace' = 'replace') {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('question', id)
    else url.searchParams.delete('question')
    if (id && mode === 'push') {
      // VitePress 的 popstate 处理器会按 history.state.scrollPosition 恢复滚动位置。
      // 在把抽屉压入新历史记录前，先为当前列表记录保存打开前的滚动位置。
      const currentState = window.history.state
      const current = currentState && typeof currentState === 'object' && !Array.isArray(currentState)
        ? currentState
        : {}
      window.history.replaceState(
        { ...current, scrollPosition: Math.round(window.scrollY) },
        '',
        window.location.href
      )
    }
    const state = withQuestionDrawerState(window.history.state, Boolean(id), mode)
    window.history[mode === 'push' ? 'pushState' : 'replaceState'](
      state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    )
  }

  function open(question: QuestionIndexItem, event?: MouseEvent) {
    const replacing = Boolean(active.value)
    opener.value = (event?.currentTarget as HTMLElement) || null
    activate(question)
    setQuestionUrl(question.id, replacing ? 'replace' : 'push')
  }

  function openRandom() {
    if (!items.value.length) return
    const candidates = items.value.filter((question) => question.id !== active.value?.id)
    const pool = candidates.length ? candidates : items.value
    open(pool[Math.floor(Math.random() * pool.length)])
  }

  async function show() {
    if (!active.value) return
    const loadingId = active.value.id
    answerShown.value = true
    answerLoading.value = true
    answerError.value = ''
    try {
      const shard = await questionBankClient.loadDetails(active.value.shard)
      if (!active.value || active.value.id !== loadingId) return
      const questionDetail = shard.questions[loadingId]
      if (!questionDetail) {
        answerError.value = '答案数据缺少当前题目。'
        return
      }
      detail.value = questionDetail
    } catch (error) {
      if (!active.value || active.value.id !== loadingId) return
      console.error('Failed to load question answer', error)
      const httpStatus = error instanceof Error ? error.message.match(/HTTP (\d+)/)?.[1] : undefined
      if (httpStatus) answerError.value = `答案数据加载失败（HTTP ${httpStatus}）。`
      else if (error instanceof Error && error.message.includes('Invalid')) answerError.value = '答案数据格式无效。'
      else if (error instanceof Error && error.message.includes('Missing')) answerError.value = '答案数据缺少当前题目。'
      else answerError.value = '答案数据加载失败，请稍后重试。'
    } finally {
      if (active.value?.id === loadingId) answerLoading.value = false
    }
  }

  function deactivate() {
    active.value = null
    detail.value = null
    answerError.value = ''
    nextTick(() => opener.value?.focus({ preventScroll: true }))
  }

  function close() {
    if (typeof window !== 'undefined' && window.history.state?.questionBankDrawer) {
      window.history.back()
      return
    }
    deactivate()
    setQuestionUrl(null)
  }

  function rate(value: QuestionRating) {
    if (!active.value) return
    ratings.value = { ...ratings.value, [active.value.id]: value }
    localStorage.setItem('question-bank-ratings', JSON.stringify(ratings.value))
  }

  function selectRelative(step: number) {
    if (!active.value || !items.value.length) return
    const current = activeIndex.value
    const nextIndex = current < 0
      ? (step > 0 ? 0 : items.value.length - 1)
      : (current + step + items.value.length) % items.value.length
    const next = items.value[nextIndex]
    if (!next || next.id === active.value.id) return
    activate(next)
    setQuestionUrl(next.id)
  }

  function openNext() {
    selectRelative(1)
  }

  function openPrev() {
    selectRelative(-1)
  }

  function onTabKeydown(event: KeyboardEvent, current: QuestionRole) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const options = views.value
    if (!options.length) return
    const currentIndex = options.indexOf(current)
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowRight'
          ? (currentIndex + 1) % options.length
          : (currentIndex - 1 + options.length) % options.length
    view.value = options[nextIndex]
    nextTick(() => document.getElementById(`question-answer-tab-${options[nextIndex]}`)?.focus())
  }

  function loadRatings() {
    try {
      const validIds = new Set(questions.value.map((question) => question.id))
      ratings.value = migrateQuestionRatings(localStorage, aliases.value, validIds)
    } catch (error) {
      console.error('Failed to migrate question-bank ratings', error)
      ratings.value = {}
    }
  }

  function startWorker() {
    if (typeof Worker === 'undefined') return
    worker = new Worker(new URL('../workers/question-search.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent) => {
      if (event.data.type === 'ready') search()
      if (event.data.type === 'results' && event.data.requestId === request) ids.value = event.data.ids
    }
    worker.onerror = () => {
      worker?.terminate()
      worker = undefined
      search()
    }
    worker.postMessage({
      type: 'init',
      roleLabels: QUESTION_ROLE_LABELS,
      questions: questions.value.map((question) => ({
        id: question.id,
        question: question.question,
        roles: [...question.roles],
        companies: [...question.companies],
        topic: question.topic,
        tags: [...question.tags],
        tagSlugs: [...question.tagSlugs],
        hardware_modules: [...question.hardware_modules],
        cluster: question.cluster
      }))
    })
  }

  const stopSync = () => {
    clearTimeout(timer)
    if (typeof window !== 'undefined') window.removeEventListener('popstate', applyUrlState)
  }

  watch([query, roles, company, topic, tag, tagSlug, cluster, hardwareModules], () => {
    if (applyingUrl) return
    page.value = 1
    syncUrl()
    clearTimeout(timer)
    timer = setTimeout(search, 120)
  })

  watch([roles, company, topic, questions], () => {
    if (!questions.value.length) return
    const availableSlugs = new Set(upstreamQuestions.value.flatMap((question) => question.tagSlugs))
    if (tag.value && !availableTagSet.value.has(tag.value)) tag.value = null
    if (tagSlug.value && !availableSlugs.has(tagSlug.value)) tagSlug.value = null
  })

  watch([items, pageSize], () => {
    if (page.value > pageCount.value) page.value = pageCount.value
  })

  watch([tagsExpanded, topicsExpanded], ([tags, topics]) => {
    saveExpandedState(tags, topics)
  })

  watch(page, () => {
    if (applyingUrl) return
    syncUrl()
    scrollToQuestionList('smooth')
  })

  watch(pageSize, () => {
    if (applyingUrl) return
    const normalized = normalizeQuestionPageSize(pageSize.value) ?? DEFAULT_QUESTION_PAGE_SIZE
    if (normalized !== pageSize.value) {
      pageSize.value = normalized
      return
    }
    page.value = 1
    syncUrl()
    scrollToQuestionList('smooth')
  })

  onMounted(async () => {
    try {
      const index = await questionBankClient.loadIndex()
      questions.value = index.questions
      aliases.value = index.aliases
      stats.value = index.stats
      ids.value = questions.value.map((question) => question.id)
      loadRatings()
      applyUrlState()
      startWorker()
      window.addEventListener('popstate', applyUrlState)
      loading.value = false
    } catch (error) {
      console.error('Failed to load question bank', error)
      loading.value = false
      message.value = '题库数据加载失败，请刷新页面重试。'
    }
  })

  onUnmounted(() => {
    stopSync()
    worker?.terminate()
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
    active,
    answerShown,
    answerLoading,
    answerError,
    view,
    page,
    pageSize,
    normalizedPageSize,
    pageCount,
    pagedItems,
    items,
    ratings,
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
    views,
    reviewedCount,
    totalReviewedCount,
    activeAnswer,
    activeAnswerPoints,
    toggle,
    selectAllRoles,
    toggleCompany,
    selectAllCompany,
    toggleTopic,
    selectAllTopic,
    toggleTag,
    selectAllTag,
    clear,
    open,
    openRandom,
    show,
    close,
    rate,
    openNext,
    openPrev,
    onTabKeydown,
    scrollToQuestionList
  }
}
