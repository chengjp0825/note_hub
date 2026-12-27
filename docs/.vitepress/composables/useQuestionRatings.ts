import { computed, ref, type Ref } from 'vue'
import {
  migrateQuestionRatings,
  saveQuestionRating,
  type QuestionIndexItem,
  type QuestionRating
} from '../lib/question-bank-client'

export function useQuestionRatings(
  questions: Ref<QuestionIndexItem[]>,
  aliases: Ref<Record<string, string>>,
  active: Ref<QuestionIndexItem | null>
) {
  const ids = computed(() => new Set(questions.value.map(({ id }) => id)))
  const ratings = ref<Record<string, QuestionRating>>({})
  const ratingLoadError = ref('')
  const failedId = ref<string | null>(null)
  const ratingError = computed(() => failedId.value === active.value?.id
    ? '本次评分未保存，请检查浏览器存储后重试。'
    : '')

  function loadRatings() {
    try {
      ratings.value = migrateQuestionRatings(window.localStorage, aliases.value, ids.value)
      ratingLoadError.value = ''
    } catch (error) {
      console.error('Failed to load question ratings', error)
      ratingLoadError.value = '无法读取复习记录，请检查浏览器存储。'
    }
  }

  function rate(value: QuestionRating) {
    if (!active.value) return
    try {
      // 写入失败时保留上次确认的评分，避免把本次操作显示为已保存。
      ratings.value = saveQuestionRating(window.localStorage, aliases.value, ids.value, active.value.id, value)
      ratingLoadError.value = ''
      failedId.value = null
    } catch (error) {
      console.error('Failed to save question rating', error)
      failedId.value = active.value.id
    }
  }

  return { ratings, ratingError, ratingLoadError, loadRatings, rate }
}
