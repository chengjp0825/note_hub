import { computed, onScopeDispose, ref, shallowReactive, shallowRef, type Ref } from 'vue'
import {
  QUESTION_RATINGS_KEY,
  migrateQuestionRatings,
  readQuestionRatings,
  saveQuestionRating,
  type QuestionIndexItem,
  type QuestionRating
} from '../lib/question-bank-client.ts'

export function useQuestionRatings(
  questions: Ref<QuestionIndexItem[]>,
  aliases: Ref<Record<string, string>>,
  active: Ref<QuestionIndexItem | null>
) {
  const ids = computed(() => new Set(questions.value.map(({ id }) => id)))
  const ratings = shallowRef<Record<string, QuestionRating>>({})
  const ratingLoadError = ref('')
  const singleTabOnly = ref(false)
  const saves = shallowReactive(new Map<string, symbol | 'failed'>())
  const currentSave = computed(() => active.value && saves.get(active.value.id))
  const ratingSaving = computed(() => typeof currentSave.value === 'symbol')
  // 写锁可能在切题后才释放。列表和练习序号都要指向实际写入失败的题。
  const failedRatingIds = computed(() => new Set(
    [...saves].filter(([, state]) => state === 'failed').map(([id]) => id)
  ))
  // 返回文章是整页导航，切到下一题后也要等待之前排队的评分写完。
  const pendingRatings = computed(() => [...saves.values()].some(save => typeof save === 'symbol'))
  const ratingError = computed(() => currentSave.value === 'failed'
    ? '本次评分未保存，请检查浏览器存储后重试。'
    : '')
  let listening = false
  let disposed = false

  function apply(snapshot: Record<string, QuestionRating>) {
    if (disposed) return
    ratings.value = snapshot
    ratingLoadError.value = ''
  }

  function loadFailed(error: unknown) {
    console.error('Failed to load question ratings', error)
    if (!disposed) ratingLoadError.value = '无法读取复习记录，请检查浏览器存储。'
  }

  // 迁移和保存都会改写整份记录，必须在同一把独占锁内重读、合并、写入。
  function withRatingLock(write: () => void) {
    const locks = window.navigator.locks
    if (locks) return locks.request(QUESTION_RATINGS_KEY, write)
    // 无 Web Locks 的环境保留原有单页评分。请求被拒绝时不能绕开锁重试。
    singleTabOnly.value = true
    write()
  }

  function refresh(event?: StorageEvent) {
    if (event && event.key !== null && event.key !== QUESTION_RATINGS_KEY) return
    try {
      const storage = window.localStorage
      if (event && event.storageArea !== storage) return
      // 连续写入时事件值可能已过期。只读当前记录，避免不同版本反复迁移。
      apply(readQuestionRatings(storage, aliases.value, ids.value))
    } catch (error) {
      loadFailed(error)
    }
  }

  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted) refresh()
  }

  async function loadRatings() {
    if (disposed || listening) return
    listening = true
    window.addEventListener('storage', refresh)
    window.addEventListener('pageshow', onPageShow)
    try {
      // 等锁时也能显示已有进度。迁移不能使用这份快照。
      if (window.navigator.locks) apply(readQuestionRatings(window.localStorage, aliases.value, ids.value))
      await withRatingLock(() => {
        if (!disposed) apply(migrateQuestionRatings(window.localStorage, aliases.value, ids.value))
      })
    } catch (error) {
      loadFailed(error)
    }
  }

  async function rate(value: QuestionRating) {
    const id = active.value?.id
    if (!id || disposed) return
    const currentAliases = aliases.value
    const currentIds = ids.value
    // 连续评分时只保留该题最后一次请求的提示，切题不改变排队中的目标。
    const attempt = Symbol()
    saves.set(id, attempt)
    try {
      await withRatingLock(() => {
        // 组件卸载后仍提交已经点击的评分，apply 会阻止更新旧视图。
        apply(saveQuestionRating(window.localStorage, currentAliases, currentIds, id, value))
        if (!disposed && saves.get(id) === attempt) saves.delete(id)
      })
    } catch (error) {
      console.error('Failed to save question rating', error)
      if (!disposed && saves.get(id) === attempt) saves.set(id, 'failed')
    }
  }

  onScopeDispose(() => {
    disposed = true
    if (!listening) return
    window.removeEventListener('storage', refresh)
    window.removeEventListener('pageshow', onPageShow)
  })

  return { ratings, ratingError, ratingSaving, failedRatingIds, pendingRatings, singleTabOnly, ratingLoadError, loadRatings, rate }
}
