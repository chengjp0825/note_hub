import { onBeforeUnmount, shallowRef, type Ref } from 'vue'
import {
  QUESTION_ROLE_LABELS,
  searchQuestionIndex,
  type QuestionBankFilters,
  type QuestionIndexItem
} from '../lib/question-bank-client'

export function useQuestionSearch(questions: Ref<QuestionIndexItem[]>, currentFilters: () => QuestionBankFilters) {
  const ids = shallowRef<string[]>([])
  const choiceCounts = shallowRef(searchQuestionIndex([], {}).counts)
  const searching = shallowRef(false)
  let lastQuery: string | null = null
  let worker: Worker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0
  let pending = false
  let disposed = false

  function applyResults({ ids: next, counts }: ReturnType<typeof searchQuestionIndex>) {
    choiceCounts.value = counts
    searching.value = false
    // 恢复历史时主线程先给出结果，排序不变就不再触发列表更新。
    const current = ids.value
    if (current.length !== next.length || next.some((id, i) => id !== current[i])) ids.value = next
  }

  function stopWorker() {
    if (!worker) return
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
    worker = undefined
  }

  function fallback(error: unknown) {
    console.warn('题库搜索 Worker 不可用，改用主线程筛选。', error)
    stopWorker()
    search()
  }

  function search(restore = false) {
    if (disposed) return
    clearTimeout(timer)
    timer = undefined
    const filters = currentFilters()
    lastQuery = filters.query ?? null
    // 历史恢复需要立刻知道目标结果数，Worker 稍后只调整相同集合的排序。
    if (!worker || restore) {
      applyResults(searchQuestionIndex(questions.value, filters))
      pending = false
    }
    if (!worker) return
    try {
      pending = true
      worker.postMessage({ type: 'search', requestId: ++request, ...filters })
    } catch (error) {
      fallback(error)
    }
  }

  function scheduleSearch() {
    if (disposed) return
    searching.value = true
    // 输入变化时立即作废旧请求，避免防抖期间收到旧结果。
    request++
    clearTimeout(timer)
    const query = currentFilters().query ?? null
    // 岗位和标签等离散操作立即执行，连续键入只发送最后一次请求。
    if (query === lastQuery) {
      search()
      return
    }
    lastQuery = query
    timer = setTimeout(() => search(), 60)
  }

  function restoreSearch(filtersChanged: boolean) {
    if (filtersChanged || pending || timer !== undefined) search(true)
  }

  function startWorker() {
    if (disposed || worker || typeof Worker === 'undefined') return
    const init = {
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
    }
    try {
      const instance = new Worker(new URL('../workers/question-search.worker.ts', import.meta.url), { type: 'module' })
      worker = instance
      instance.onmessage = ({ data }) => {
        if (worker !== instance) return
        if (data.type === 'ready' && !pending && timer === undefined && lastQuery) search()
        if (data.type === 'results' && data.requestId === request) {
          pending = false
          applyResults(data)
        }
      }
      instance.onerror = instance.onmessageerror = (event: Event) => {
        if (worker === instance) fallback(event)
      }
      instance.postMessage(init)
    } catch (error) {
      fallback(error)
    }
  }

  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    stopWorker()
  })

  return { ids, choiceCounts, searching, restoreSearch, scheduleSearch, startWorker }
}
