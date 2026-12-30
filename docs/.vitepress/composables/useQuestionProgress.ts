import { computed, type Ref } from 'vue'
import type { QuestionIndexItem, QuestionRating } from '../lib/question-bank-client.ts'

export function useQuestionProgress(
  questions: Readonly<Ref<QuestionIndexItem[]>>,
  items: Readonly<Ref<QuestionIndexItem[]>>,
  ratings: Readonly<Ref<Record<string, QuestionRating>>>
) {
  // 本地存储可能包含其他版本的题号，概览只统计当前索引内的题。
  const ratingCounts = computed(() => {
    const counts = { mastered: 0, uncertain: 0, review: 0 }
    for (const { id } of questions.value) {
      const rating = ratings.value[id]
      if (Object.hasOwn(ratings.value, id) && Object.hasOwn(counts, rating)) counts[rating]++
    }
    return counts
  })
  const totalReviewedCount = computed(() => {
    const { mastered, uncertain, review } = ratingCounts.value
    return mastered + uncertain + review
  })
  // 练习范围跨越所有结果页。按题号排除已自评的题，多个岗位共用一次评分。
  const remainingItems = computed(() => items.value.filter(({ id }) => !Object.hasOwn(ratings.value, id)))
  const reviewedCount = computed(() => items.value.length - remainingItems.value.length)
  const unpracticedCount = computed(() => questions.value.length - totalReviewedCount.value)
  const reviewItems = computed(() => {
    const required: QuestionIndexItem[] = []
    const uncertain: QuestionIndexItem[] = []
    for (const item of items.value) {
      const value = ratings.value[item.id]
      if (value === 'review') required.push(item)
      if (value === 'uncertain') uncertain.push(item)
    }
    return required.concat(uncertain)
  })

  function percent(count: number) {
    return questions.value.length ? Math.round(count / questions.value.length * 100) : 0
  }

  return { ratingCounts, totalReviewedCount, reviewedCount, unpracticedCount, reviewItems, remainingItems, percent }
}
