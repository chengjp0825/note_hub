import { computed, nextTick, onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import { questionBankClient } from '../lib/question-bank-data'
import type { QuestionDetail, QuestionIndexItem, QuestionRole } from '../lib/question-bank-client'

export const roundTitles = { review: '薄弱题复习', remaining: '顺序练习' } as const

export interface PracticeRound {
  kind: 'article' | keyof typeof roundTitles
  title: string
  articleUrl?: string
  items: readonly QuestionIndexItem[]
}

interface DrawerOptions {
  items: Readonly<Ref<QuestionIndexItem[]>>
  roles: Readonly<Ref<QuestionRole[]>>
  setQuestionUrl(id: string | null, mode?: 'push' | 'replace'): void
  backFromDrawer(): boolean
}

class AnswerRendererError extends Error {}

async function loadAnswerRenderer() {
  try {
    return (await import('../components/QuestionAnswer.vue')).default
  } catch (cause) {
    throw new AnswerRendererError('Failed to load QuestionAnswer', { cause })
  }
}

export function useQuestionDrawer({ items, roles, setQuestionUrl, backFromDrawer }: DrawerOptions) {
  const active = ref<QuestionIndexItem | null>(null)
  const practice = shallowRef<PracticeRound | null>(null)
  const sequence = computed(() => practice.value?.items ?? items.value)
  const detail = ref<QuestionDetail | null>(null)
  const answerRenderer = shallowRef<Awaited<ReturnType<typeof loadAnswerRenderer>>>()
  const answerShown = ref(false)
  const answerLoading = ref(false)
  const answerError = ref('')
  const answerNeedsRefresh = ref(false)
  const view = ref<QuestionRole | null>(null)
  let opener: HTMLElement | null = null
  // 同一题可能被反复打开，题号无法区分不同轮次的请求。
  let request = 0
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    request++
    opener = null
  })

  const views = computed(() => active.value?.answerViews || [])
  const activeIndex = computed(() => active.value
    ? sequence.value.findIndex((question) => question.id === active.value?.id)
    : -1)
  const canGoPrev = computed(() => practice.value ? activeIndex.value > 0 : canCycle())
  const canGoNext = computed(() => practice.value ? activeIndex.value < sequence.value.length - 1 : canCycle())
  function canCycle() {
    return sequence.value.length > 1 || (sequence.value.length === 1 && activeIndex.value < 0)
  }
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

  let activatedRoles = ''
  function applyQuestionFromUrl(
    question: QuestionIndexItem | null,
    round: PracticeRound | null = null,
    openerId?: string
  ) {
    if (!question) {
      if (active.value || openerId) deactivate(openerId)
      return
    }
    practice.value = round
    if (active.value?.id !== question.id) {
      activate(question)
    } else if (activatedRoles !== roles.value.join(',')) {
      selectDefaultView(question)
    }
  }

  function resetAnswer() {
    request++
    detail.value = null
    answerError.value = ''
    answerNeedsRefresh.value = false
    answerShown.value = false
    answerLoading.value = false
  }

  function activate(question: QuestionIndexItem) {
    resetAnswer()
    active.value = question
    selectDefaultView(question)
  }

  function selectDefaultView(question: QuestionIndexItem) {
    activatedRoles = roles.value.join(',')
    view.value = roles.value.find((role) => question.answerViews.includes(role)) || question.answerViews[0] || null
  }

  function open(question: QuestionIndexItem, event?: MouseEvent, round: PracticeRound | null = null) {
    const replacing = Boolean(active.value)
    if (!replacing) opener = (event?.currentTarget as HTMLElement) || null
    practice.value = round
    activate(question)
    setQuestionUrl(question.id, replacing ? 'replace' : 'push')
  }

  function startRound(kind: keyof typeof roundTitles, questions: QuestionIndexItem[], event?: MouseEvent) {
    if (!questions.length) return
    // 本轮题序在开始时确定，改评或其他标签页写入只影响下次选题。
    open(questions[0], event, { kind, title: roundTitles[kind], items: questions.slice() })
  }

  function startReview(questions: QuestionIndexItem[], event?: MouseEvent) {
    startRound('review', questions, event)
  }

  function startRemaining(questions: QuestionIndexItem[], event?: MouseEvent) {
    startRound('remaining', questions, event)
  }

  function openRandom(event?: MouseEvent) {
    if (!items.value.length) return
    const candidates = items.value.filter((question) => question.id !== active.value?.id)
    const pool = candidates.length ? candidates : items.value
    open(pool[Math.floor(Math.random() * pool.length)], event)
  }

  async function show() {
    if (disposed || !active.value) return
    const token = ++request
    const loadingId = active.value.id
    answerNeedsRefresh.value = false
    answerShown.value = true
    answerLoading.value = true
    answerError.value = ''
    try {
      // 只在查看答案时并行加载渲染器与分片，两者就绪后再显示答案和评分。
      const [shard, renderer] = await Promise.all([
        questionBankClient.loadDetails(active.value.shard),
        answerRenderer.value ?? loadAnswerRenderer()
      ])
      if (token !== request) return
      const questionDetail = shard.questions[loadingId]
      if (!questionDetail) {
        answerError.value = '答案数据缺少当前题目。'
        return
      }
      answerRenderer.value = renderer
      detail.value = questionDetail
    } catch (error) {
      if (token !== request) return
      console.error('Failed to load question answer', error)
      const httpStatus = error instanceof Error ? error.message.match(/HTTP (\d+)/)?.[1] : undefined
      if (error instanceof AnswerRendererError) {
        // 发布后旧页面引用的脚本可能已不存在，重试相同的模块地址无法获取新版。
        answerNeedsRefresh.value = true
        answerError.value = '答案显示组件加载失败，请刷新题库后重试。'
      } else if (error instanceof Error && 'code' in error && error.code === 'QUESTION_BANK_VERSION_MISMATCH') {
        answerNeedsRefresh.value = true
        answerError.value = '题库版本已变化，请刷新页面后查看答案。'
      } else if (httpStatus === '404') {
        // 回滚到分片较少的版本后，旧索引中的地址可能已经不存在。
        answerNeedsRefresh.value = true
        answerError.value = '未找到答案数据（HTTP 404），请刷新题库后重试。'
      } else if (httpStatus) answerError.value = `答案数据加载失败（HTTP ${httpStatus}）。`
      else if (error instanceof Error && error.message.includes('Invalid')) answerError.value = '答案数据格式无效。'
      else if (error instanceof Error && error.message.includes('Missing')) answerError.value = '答案数据缺少当前题目。'
      else answerError.value = '答案数据加载失败，请稍后重试。'
    } finally {
      if (token === request) answerLoading.value = false
    }
  }

  function deactivate(openerId?: string) {
    resetAnswer()
    const kind = practice.value?.kind
    practice.value = null
    active.value = null
    view.value = null
    const target = opener
    opener = null
    nextTick(() => {
      if (disposed || active.value) return
      let focusTarget = target
      // 前进恢复的抽屉没有原始点击元素，改评也可能让复习入口消失。
      if ((!target || target.isConnected === false) && typeof document !== 'undefined') {
        const restored = openerId && document.getElementById(openerId)
        focusTarget = (restored && restored.matches('.bank .review, .bank .resume, .bank .random, .bank .card') && restored) ||
          (kind === 'review' && document.querySelector<HTMLElement>('.bank .review')) ||
          (kind === 'remaining' && document.querySelector<HTMLElement>('.bank .resume')) ||
          document.querySelector<HTMLElement>('.bank .random') ||
          document.querySelector<HTMLElement>('.bank .filter-toggle')
      }
      focusTarget?.focus({ preventScroll: true })
    })
  }

  function close() {
    if (backFromDrawer()) return
    deactivate()
    setQuestionUrl(null)
  }

  function selectRelative(step: number) {
    if (!active.value || !(step > 0 ? canGoNext.value : canGoPrev.value)) return
    const list = sequence.value
    const current = activeIndex.value
    const nextIndex = current < 0
      ? (step > 0 ? 0 : list.length - 1)
      : (current + step + list.length) % list.length
    const next = list[nextIndex]
    if (!next || next.id === active.value.id) return
    activate(next)
    setQuestionUrl(next.id, 'replace')
  }

  function openNext() {
    selectRelative(1)
  }

  function openPrev() {
    selectRelative(-1)
  }

  function onTabKeydown(event: KeyboardEvent, current: QuestionRole) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const options = views.value
    if (options.length < 2) return
    event.preventDefault()
    const currentIndex = options.indexOf(current)
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowRight'
          ? (currentIndex + 1) % options.length
          : (currentIndex - 1 + options.length) % options.length
    view.value = options[nextIndex]
    const question = active.value
    nextTick(() => {
      if (disposed || typeof document === 'undefined' || active.value !== question || view.value !== options[nextIndex]) return
      document.getElementById(`question-answer-tab-${options[nextIndex]}`)?.focus()
    })
  }

  return {
    getOpenerId: () => opener?.id,
    practice, activeIndex, canGoPrev, canGoNext, startReview, startRemaining,
    active, view, views, activeAnswer, activeAnswerPoints,
    answerRenderer, answerShown, answerLoading, answerError, answerNeedsRefresh,
    show, open, openRandom, close, openNext, openPrev, onTabKeydown, applyQuestionFromUrl
  }
}
