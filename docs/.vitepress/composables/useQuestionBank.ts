import { computed, onMounted, onBeforeUnmount, ref, shallowRef, type InjectionKey } from 'vue'
import { useQuestionNavigation } from './useQuestionNavigation'
import { useQuestionSearch } from './useQuestionSearch'
import { useQuestionRatings } from './useQuestionRatings'
import { questionBankClient } from '../lib/question-bank-data'
import { useQuestionFilters } from './useQuestionFilters'
import { useQuestionProgress } from './useQuestionProgress'
import type { QuestionBankIndex, QuestionIndexItem } from '../lib/question-bank-client'

export type QuestionBankContext = ReturnType<typeof useQuestionBank>
export const QUESTION_BANK_KEY: InjectionKey<QuestionBankContext> = Symbol('question-bank')

export function useQuestionBank(articles: Record<string, { title: string, url: string, questionIds: string[] }> = {}) {
  // 索引加载后只整体替换，筛选和评分都不会修改原题。
  const questions = shallowRef<QuestionIndexItem[]>([])
  const aliases = shallowRef<Record<string, string>>({})
  const stats = shallowRef<QuestionBankIndex['stats'] | null>(null)
  const loading = ref(true)
  const message = ref('')
  const { currentFilters, restoreFilters, ...filters } = useQuestionFilters(questions, stats)
  const { ids, searching, choiceCounts, restoreSearch, scheduleSearch, startWorker } = useQuestionSearch(questions, currentFilters)
  let disposed = false

  const lookup = computed(() => new Map(questions.value.map((question) => [question.id, question])))
  const items = computed(() => ids.value
    .map((id) => lookup.value.get(id))
    .filter((question): question is QuestionIndexItem => Boolean(question)))
  const { startNavigation, ...navigation } = useQuestionNavigation({
    items, roles: filters.roles, aliases, articles, currentFilters, restoreFilters, restoreSearch, scheduleSearch,
    getQuestion: (id) => lookup.value.get(id)
  })
  const { ratings, loadRatings, ...ratingControls } =
    useQuestionRatings(questions, aliases, navigation.active)

  onMounted(async () => {
    try {
      const index = await questionBankClient.loadIndex()
      if (disposed) return
      questions.value = index.questions
      aliases.value = index.aliases
      stats.value = index.stats
      // 跨标签页的评分迁移可能正在排队，不阻塞浏览和检索。
      void loadRatings()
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
    questions, stats, loading, message, items, ratings, searching, choiceCounts,
    ...filters,
    ...navigation,
    ...ratingControls,
    ...useQuestionProgress(questions, items, ratings)
  }
}
