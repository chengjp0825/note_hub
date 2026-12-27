import { computed, ref, type Ref } from 'vue'
import {
  DEFAULT_QUESTION_PAGE_SIZE,
  normalizeQuestionPage,
  normalizeQuestionPageSize
} from '../lib/question-bank-query.ts'
import type { QuestionIndexItem } from '../lib/question-bank-client.ts'

export function useQuestionPagination(items: Readonly<Ref<QuestionIndexItem[]>>) {
  const requestedPage = ref(1)
  const size = ref(DEFAULT_QUESTION_PAGE_SIZE)
  const normalizedPageSize = computed(() => size.value)
  const pageCount = computed(() => Math.max(1, Math.ceil(items.value.length / size.value)))
  const page = computed({
    get: () => Math.min(requestedPage.value, pageCount.value),
    set(value: number) {
      requestedPage.value = Math.min(normalizeQuestionPage(value) ?? 1, pageCount.value)
    }
  })
  const pageSize = computed({
    get: () => size.value,
    set(value: number) {
      size.value = normalizeQuestionPageSize(value) ?? DEFAULT_QUESTION_PAGE_SIZE
      resetPage()
    }
  })
  const pagedItems = computed(() => {
    const start = (page.value - 1) * size.value
    return items.value.slice(start, start + size.value)
  })

  function restorePage(page: number | null, pageSize: number | null) {
    // 恢复时列表可能仍是上一次筛选的结果，等新结果就绪后再由调用方持久裁剪。
    size.value = normalizeQuestionPageSize(pageSize) ?? DEFAULT_QUESTION_PAGE_SIZE
    requestedPage.value = normalizeQuestionPage(page) ?? 1
  }

  function clampPage() {
    requestedPage.value = page.value
  }

  function resetPage() {
    requestedPage.value = 1
  }

  return { page, pageSize, normalizedPageSize, pageCount, pagedItems, restorePage, clampPage, resetPage }
}
