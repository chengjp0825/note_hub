import { computed, nextTick, onBeforeUnmount, watch, type Ref } from 'vue'
import { useQuestionDrawer } from './useQuestionDrawer'
import { useQuestionPagination } from './useQuestionPagination'
import {
  parseQuestionBankQuery,
  serializeQuestionBankQuery,
  withQuestionDrawerState,
  type QuestionBankFilters,
  type QuestionIndexItem,
  type QuestionRole
} from '../lib/question-bank-client'

interface NavigationOptions {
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
  const { applyQuestionFromUrl, ...drawer } = useQuestionDrawer({ items, roles, setQuestionUrl, backFromDrawer })
  const filterKey = computed(() => JSON.stringify(currentFilters()))
  const pathname = typeof window === 'undefined' ? null : window.location.pathname
  let listening = false
  let lastFilters = ''
  let lastPage = 1
  let lastSize = 0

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
    applyQuestionFromUrl(parsed.questionId ? options.getQuestion(parsed.questionId) ?? null : null)
    writeUrl(parsed.questionId)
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
    if (pageChanged) scrollToQuestionList()
  })

  function scrollToQuestionList(behavior: ScrollBehavior = 'smooth') {
    nextTick(() => {
      if (!isCurrentPage() || typeof document === 'undefined') return
      const target = document.querySelector('.bank .count')
      if (!target) return
      const navHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 64
      const top = target.getBoundingClientRect().top + window.scrollY - navHeight - 16
      window.scrollTo({ top: Math.max(0, top), behavior })
    })
  }

  function setQuestionUrl(id: string | null, mode: 'push' | 'replace' = 'replace') {
    if (!isCurrentPage()) return
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('question', id)
    else url.searchParams.delete('question')
    const history = window.history
    if (mode === 'push') {
      // 在压入抽屉记录前，把列表位置存入 VitePress 读取的字段。
      history.replaceState({ ...history.state, scrollPosition: Math.round(window.scrollY) }, '', window.location.href)
    }
    history[mode === 'push' ? 'pushState' : 'replaceState'](
      withQuestionDrawerState(history.state, Boolean(id), mode), '', url.pathname + url.search + url.hash
    )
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
    restore()
  }

  onBeforeUnmount(() => {
    if (listening) window.removeEventListener('popstate', restore)
    listening = false
  })

  return { ...drawer, page, pageSize, normalizedPageSize, pageCount, pagedItems, scrollToQuestionList, startNavigation }
}
