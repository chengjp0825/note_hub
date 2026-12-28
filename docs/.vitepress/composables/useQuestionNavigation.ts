import { computed, nextTick, onBeforeUnmount, watch, type Ref } from 'vue'
import { useQuestionDrawer, type PracticeRound } from './useQuestionDrawer'
import { useQuestionPagination } from './useQuestionPagination'
import {
  parseQuestionBankQuery,
  resolveQuestionId,
  serializeQuestionBankQuery,
  type QuestionBankFilters
} from '../lib/question-bank-query'
import {
  withQuestionDrawerState,
  type QuestionIndexItem,
  type QuestionRole
} from '../lib/question-bank-client'

interface NavigationOptions {
  articles: Record<string, { title: string, url: string, questionIds: string[] }>
  items: Readonly<Ref<QuestionIndexItem[]>>
  roles: Readonly<Ref<QuestionRole[]>>
  aliases: Readonly<Ref<Record<string, string>>>
  getQuestion(id: string): QuestionIndexItem | undefined
  currentFilters(): QuestionBankFilters
  restoreFilters(filters: QuestionBankFilters): void
  restoreSearch(filtersChanged: boolean): void
  scheduleSearch(): void
}

export function useQuestionNavigation(options: NavigationOptions) {
  const { items, roles, aliases, currentFilters } = options
  const { page, pageSize, normalizedPageSize, pageCount, pagedItems, restorePage, resetPage, clampPage } =
    useQuestionPagination(items)
  const { applyQuestionFromUrl, getOpenerId, ...drawer } = useQuestionDrawer({ items, roles, setQuestionUrl, backFromDrawer })
  const filterKey = computed(() => JSON.stringify(currentFilters()))
  const pathname = typeof window === 'undefined' ? null : window.location.pathname
  let listening = false
  let lastFilters = ''
  let lastPage = 1
  let lastSize = 0
  let lastSearch = ''

  // VitePress 可能先触发 popstate 再卸载旧页面，此时不要修改目标页。
  function isCurrentPage() {
    return listening && window.location.pathname === pathname
  }

  function writeUrl(questionId?: string | null) {
    const url = new URL(window.location.href)
    const params = serializeQuestionBankQuery(url.search, {
      ...currentFilters(), page: page.value, pageSize: pageSize.value
    })
    if (questionId) params.set('question', questionId)
    url.search = params.toString()
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    lastSearch = url.search
    lastFilters = filterKey.value
    lastPage = page.value
    lastSize = pageSize.value
    window.dispatchEvent(new CustomEvent('question-bank-filter-change'))
  }

  function restore() {
    if (!isCurrentPage()) return
    const parsed = parseQuestionBankQuery(window.location.search, aliases.value)
    options.restoreFilters(parsed)
    options.restoreSearch(filterKey.value !== lastFilters)
    restorePage(parsed.page ?? null, parsed.pageSize ?? null)
    clampPage()
    const question = parsed.questionId ? options.getQuestion(parsed.questionId) ?? null : null
    const opener = window.history.state?.questionBankOpener
    applyQuestionFromUrl(question, question && restorePractice(question), typeof opener === 'string' ? opener : undefined)
    writeUrl(parsed.questionId)
  }

  function onRouteChange() {
    // popstate 已同步过的页面无需二次恢复，否则会重置刚切换的视角和搜索。
    if (window.location.search !== lastSearch) restore()
  }

  function restorePractice(question: QuestionIndexItem): PracticeRound | null {
    const articleId = new URLSearchParams(window.location.search).get('practiceArticle')
    if (articleId !== null) {
      const source = Object.hasOwn(options.articles, articleId) ? options.articles[articleId] : null
      if (source?.questionIds.includes(question.id)) {
        const ordered = source.questionIds.flatMap(id => options.getQuestion(id) ?? [])
        return { kind: 'article', title: source.title, articleUrl: source.url, items: ordered }
      }
      // 文章改版或分享链接不完整时，仍可查看指定题目，不跳到无关题。
      return { kind: 'article', title: '关联已变更，仅查看本题', items: [question] }
    }
    const state = window.history.state
    const ids: unknown = state?.questionBankReview
    if (!state?.questionBankDrawer || !Object.hasOwn(state, 'questionBankReview')) return null
    // 发布后旧题号可能已合并或下线。失效记录不能把复习范围扩大成整个列表。
    const restored = new Set<string>()
    const available = new Map(items.value.map(q => [q.id, q]))
    if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) {
      for (const id of ids) restored.add(resolveQuestionId(id, aliases.value))
    }
    const ordered = [...restored].flatMap(id => available.get(id) ?? [])
    return restored.has(question.id) && ordered.length === restored.size
      ? { kind: 'review', title: '薄弱题复习', items: ordered }
      : { kind: 'review', title: '复习范围已变更，仅查看本题', items: [question] }
  }

  // 对比最后一次同步的值，区分用户操作和历史恢复，不依赖 nextTick 的回调顺序。
  watch([filterKey, page, pageSize], () => {
    if (!isCurrentPage()) return
    const filtersChanged = lastFilters !== filterKey.value
    if (filtersChanged) {
      resetPage()
      options.scheduleSearch()
    }
    const pageChanged = lastPage !== page.value || lastSize !== pageSize.value
    if (!filtersChanged && !pageChanged) return
    writeUrl()
  })

  // 筛选和编辑每页数量也会重置页码，只有主动翻页才移动视口和焦点。
  function scrollToQuestionList(keyboard: boolean) {
    nextTick(() => {
      if (!isCurrentPage() || typeof document === 'undefined') return
      const target = document.querySelector('.bank .count')
      if (!target) return
      const navHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 64
      const top = target.getBoundingClientRect().top + window.scrollY - navHeight - 16
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      document.querySelector<HTMLElement>('.bank .list .card')?.focus({ preventScroll: true })
      window.scrollTo({ top: Math.max(0, top), behavior: keyboard || reduceMotion ? 'instant' : 'smooth' })
    })
  }

  function setQuestionUrl(id: string | null, mode: 'push' | 'replace' = 'replace') {
    if (!isCurrentPage()) return
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('question', id)
    else url.searchParams.delete('question')
    if (!id || drawer.practice.value?.kind !== 'article') url.searchParams.delete('practiceArticle')
    const history = window.history
    if (mode === 'push') {
      // VitePress 首次后退可能重建整页，元素引用随之失效。只在列表记录保存原按钮 ID。
      history.replaceState({
        ...history.state, scrollPosition: Math.round(window.scrollY), questionBankOpener: getOpenerId()
      }, '', window.location.href)
    }
    const state = withQuestionDrawerState(history.state, Boolean(id), mode)
    delete state.questionBankOpener
    // 本机复习顺序只属于当前抽屉的历史记录，复制链接不泄露个人队列。
    if (id && drawer.practice.value?.kind === 'review') {
      state.questionBankReview = drawer.practice.value.items.map(q => q.id)
    } else {
      delete state.questionBankReview
    }
    history[mode === 'push' ? 'pushState' : 'replaceState'](state, '', url.pathname + url.search + url.hash)
    lastSearch = url.search
  }

  function backFromDrawer() {
    if (!isCurrentPage() || !window.history.state?.questionBankDrawer) return false
    window.history.back()
    return true
  }

  function startNavigation() {
    if (listening || typeof window === 'undefined' || window.location.pathname !== pathname) return
    listening = true
    window.addEventListener('popstate', restore)
    window.addEventListener('question-bank-route-change', onRouteChange)
    restore()
  }

  onBeforeUnmount(() => {
    if (!listening) return
    window.removeEventListener('popstate', restore)
    window.removeEventListener('question-bank-route-change', onRouteChange)
    listening = false
  })

  return { ...drawer, page, pageSize, normalizedPageSize, pageCount, pagedItems, scrollToQuestionList, startNavigation }
}
