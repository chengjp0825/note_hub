import { computed, nextTick, onScopeDispose, ref, type Ref } from 'vue'
import { questionBankClient } from '../lib/question-bank-data'
import type { QuestionDetail, QuestionIndexItem, QuestionRole } from '../lib/question-bank-client'

interface DrawerOptions {
  items: Readonly<Ref<QuestionIndexItem[]>>
  roles: Readonly<Ref<QuestionRole[]>>
  setQuestionUrl(id: string | null, mode?: 'push' | 'replace'): void
  backFromDrawer(): boolean
}

export function useQuestionDrawer({ items, roles, setQuestionUrl, backFromDrawer }: DrawerOptions) {
  const active = ref<QuestionIndexItem | null>(null)
  const detail = ref<QuestionDetail | null>(null)
  const answerShown = ref(false)
  const answerLoading = ref(false)
  const answerError = ref('')
  const answerOutdated = ref(false)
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

  function applyQuestionFromUrl(question: QuestionIndexItem | null) {
    if (question && active.value?.id !== question.id) activate(question)
    if (!question && active.value) deactivate()
  }

  function resetAnswer() {
    request++
    detail.value = null
    answerError.value = ''
    answerOutdated.value = false
    answerShown.value = false
    answerLoading.value = false
  }

  function activate(question: QuestionIndexItem) {
    resetAnswer()
    active.value = question
    view.value = roles.value.find((role) => question.answerViews.includes(role)) || question.answerViews[0] || null
  }

  function open(question: QuestionIndexItem, event?: MouseEvent) {
    const replacing = Boolean(active.value)
    if (!replacing) opener = (event?.currentTarget as HTMLElement) || null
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
    if (disposed || !active.value) return
    const token = ++request
    const loadingId = active.value.id
    answerOutdated.value = false
    answerShown.value = true
    answerLoading.value = true
    answerError.value = ''
    try {
      const shard = await questionBankClient.loadDetails(active.value.shard)
      if (token !== request) return
      const questionDetail = shard.questions[loadingId]
      if (!questionDetail) {
        answerError.value = '答案数据缺少当前题目。'
        return
      }
      detail.value = questionDetail
    } catch (error) {
      if (token !== request) return
      console.error('Failed to load question answer', error)
      const httpStatus = error instanceof Error ? error.message.match(/HTTP (\d+)/)?.[1] : undefined
      if (error instanceof Error && 'code' in error && error.code === 'QUESTION_BANK_VERSION_MISMATCH') {
        answerOutdated.value = true
        answerError.value = '题库版本已变化，请刷新页面后查看答案。'
      } else if (httpStatus === '404') {
        // 回滚到分片较少的版本后，旧索引中的地址可能已经不存在。
        answerOutdated.value = true
        answerError.value = '未找到答案数据（HTTP 404），请刷新题库后重试。'
      } else if (httpStatus) answerError.value = `答案数据加载失败（HTTP ${httpStatus}）。`
      else if (error instanceof Error && error.message.includes('Invalid')) answerError.value = '答案数据格式无效。'
      else if (error instanceof Error && error.message.includes('Missing')) answerError.value = '答案数据缺少当前题目。'
      else answerError.value = '答案数据加载失败，请稍后重试。'
    } finally {
      if (token === request) answerLoading.value = false
    }
  }

  function deactivate() {
    resetAnswer()
    active.value = null
    view.value = null
    const target = opener
    opener = null
    nextTick(() => {
      if (!disposed && !active.value) target?.focus({ preventScroll: true })
    })
  }

  function close() {
    if (backFromDrawer()) return
    deactivate()
    setQuestionUrl(null)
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
    const question = active.value
    nextTick(() => {
      if (disposed || typeof document === 'undefined' || active.value !== question || view.value !== options[nextIndex]) return
      document.getElementById(`question-answer-tab-${options[nextIndex]}`)?.focus()
    })
  }

  return {
    active, view, views, activeAnswer, activeAnswerPoints,
    answerShown, answerLoading, answerError, answerOutdated,
    show, open, openRandom, close, openNext, openPrev, onTabKeydown, applyQuestionFromUrl
  }
}
