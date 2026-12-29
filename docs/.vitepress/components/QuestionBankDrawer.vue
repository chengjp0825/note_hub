<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { withBase } from 'vitepress'
import { data } from '../../question-links.data.mts'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import { ORIGIN_LABELS } from '../lib/question-bank-origin.mjs'
import {
  CLASSIFICATION_LABELS,
  QUESTION_ROLE_LABELS,
  RATING_LABELS,
  type QuestionSource
} from '../lib/question-bank-client'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankDrawer must be used inside QuestionBank')

const {
  active,
  answerRenderer: QuestionAnswer,
  answerShown,
  answerLoading,
  answerError,
  answerNeedsRefresh,
  view,
  views,
  activeAnswer,
  ratings,
  failedRatingIds,
  ratingError,
  ratingLoadError,
  ratingSaving,
  pendingRatings,
  singleTabOnly,
  practice,
  activeIndex,
  items,
  canGoPrev,
  canGoNext,
  close,
  show,
  rate,
  openNext,
  openPrev,
  onTabKeydown
} = bank

const relatedArticles = computed(() => {
  const id = active.value?.id
  if (!id || !Object.hasOwn(data.questions, id)) return []
  return data.questions[id].articleIds.map(articleId => ({ id: articleId, ...data.articles[articleId] }))
})

const labels = QUESTION_ROLE_LABELS
const missedRating = computed(() => {
  if (!failedRatingIds.value.size) return 0
  const sequence = practice.value?.items ?? items.value
  return sequence.findIndex(({ id }) => id !== active.value?.id && failedRatingIds.value.has(id)) + 1
})
const confirmedRating = computed(() => {
  const id = active.value?.id
  return id && !ratingLoadError.value && Object.hasOwn(ratings.value, id) ? ratings.value[id] : null
})
const prompt = computed(() => {
  const round = practice.value
  if (round && round.items.length > 1 && activeIndex.value === 0) {
    if (round.kind === 'review') return '复习所有结果页的薄弱题，先看「需要复习」，再看「还模糊」。'
    if (round.kind === 'remaining') return '按列表顺序练习未评分的题，范围包含所有分页。'
  }
  return views.value.length > 1 ? `先试着回答，再核对 ${views.value.length} 个岗位的作答要点。` : '先试着回答，再核对作答要点。'
})
function refreshBank() {
  window.location.reload()
}
const recall = ref<HTMLElement | null>(null)
function showAnswer() {
  // 查看或重试按钮会被加载状态替换，让键盘焦点留在同一个回答区。
  recall.value?.focus({ preventScroll: true })
  void show()
}

const panel = ref<HTMLElement | null>(null)
const body = ref<HTMLElement | null>(null)
const heading = ref<HTMLElement | null>(null)
let previousBodyOverflow = ''
let scrollLocked = false

function lockPageScroll(locked: boolean) {
  if (typeof document === 'undefined') return
  if (locked) {
    if (scrollLocked) return
    scrollLocked = true
    previousBodyOverflow = document.body.style.overflow
    // 横向零抖动由 html:has(.bank) 的 scrollbar-gutter: stable 保证，不再额外补偿 padding-right。
    document.body.style.overflow = 'hidden'
  } else {
    if (!scrollLocked) return
    scrollLocked = false
    document.body.style.overflow = previousBodyOverflow
  }
}

function focusablePanelElements() {
  return panel.value
    ? [...panel.value.querySelectorAll<HTMLElement>('button,[href],summary,input,select,textarea,[tabindex]')]
      .filter(element => {
        // Chrome 可能为收起的 details 内部链接返回布局框，但 Tab 只会停在摘要上。
        const collapsed = element.closest('details:not([open])')
        if (collapsed && collapsed.querySelector(':scope > summary') !== element) return false
        return element.tabIndex >= 0 && !element.hasAttribute('disabled') && element.getClientRects().length
      })
    : []
}

function isEditableTarget(target: EventTarget | null) {
  const element = target instanceof HTMLElement ? target : null
  if (!element) return false
  return element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)
}

function onKeydown(event: KeyboardEvent) {
  if (!active.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (isEditableTarget(event.target)) return
  if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !event.defaultPrevented &&
    !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
    const role = (event.target as HTMLElement | null)?.getAttribute?.('role')
    if (role === 'tab' && views.value.length > 1) return
    event.preventDefault()
    if (event.key === 'ArrowRight') openNext()
    else openPrev()
    return
  }
  if (event.key !== 'Tab') return
  const elements = focusablePanelElements()
  if (!elements.length) return
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

function selectView(name: NonNullable<typeof view.value>) {
  view.value = name
}

function sourceLabel(source: QuestionSource, field: 'classification') {
  return CLASSIFICATION_LABELS[source[field]] || source[field]
}

function sourceRefs(source: QuestionSource) {
  return {
    questionBankIds: source.questionBankIds || [],
    probeIds: source.probeIds || []
  }
}

watch(active, (question, previous) => {
  lockPageScroll(Boolean(question))
  if (!question) return
  nextTick(() => {
    if (active.value !== question) return
    if (!previous || previous.id !== question.id) body.value?.scrollTo({ top: 0 })
    // 连续按键切题时保留顶栏焦点，其他入口先读题干，下一次 Tab 直达查看按钮。
    if (panel.value?.querySelector('.nav-btn:focus:enabled')) return
    heading.value?.focus({ preventScroll: true })
  })
}, { immediate: true })

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  lockPageScroll(false)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="active" class="mask" @click.self="close">
        <aside
          ref="panel"
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          aria-labelledby="question-drawer-title"
        >
          <header class="drawer-bar">
            <p v-if="practice" aria-live="polite" :title="practice.title + ' · ' + active.id">
              {{ activeIndex + 1 }} / {{ practice.items.length }} · {{ practice.title }}
            </p>
            <p v-else :title="active.id" aria-live="polite">
              <span v-if="activeIndex >= 0">{{ activeIndex + 1 }} / {{ items.length }} · </span>{{ active.topic }}
            </p>
            <div class="drawer-bar-actions">
              <button type="button" class="nav-btn" :disabled="!canGoPrev" aria-label="上一题" title="上一题（←）" @click="openPrev">←</button>
              <button type="button" class="nav-btn" :disabled="!canGoNext" aria-label="下一题" title="下一题（→）" @click="openNext">→</button>
              <button type="button" class="x" aria-label="关闭题目详情" title="关闭（Esc）" @click="close">×</button>
            </div>
          </header>
          <div ref="body" class="drawer-body">
            <h2 id="question-drawer-title" ref="heading" tabindex="-1">{{ active.question }}</h2>
            <div class="question-context">
              <span class="depth" :class="`depth-${active.depth}`" :title="`难度 ${active.depth}`">{{ active.depth }}</span>
              <span v-if="practice">{{ active.topic }}</span>
              <span>{{ active.roles.map((role) => labels[role]).join('、') }}</span>
              <span v-for="tag in active.tags" :key="tag">#{{ tag }}</span>
            </div>
            <p v-if="ratingError && !answerShown" class="answer-error" role="alert">本题评分未保存，展开参考回答后可重新评分。</p>
            <p v-else-if="missedRating" class="answer-error" role="alert">第 {{ missedRating }} 题的评分未保存，请回到该题重试。</p>
            <section ref="recall" class="recall-section" tabindex="-1" aria-label="参考回答">
              <div v-if="!answerShown" class="recall-prompt">
                <span>{{ prompt }}</span>
                <button class="primary" @click="showAnswer">查看参考回答</button>
              </div>
              <div v-else-if="answerLoading" class="answer-loading" aria-live="polite">
                <span>正在加载答案…</span>
                <i></i>
                <i></i>
                <i></i>
              </div>
              <template v-else-if="answerError">
                <span class="answer-error">{{ answerError }}</span>
                <button v-if="answerNeedsRefresh" class="primary" @click="refreshBank">刷新题库</button>
                <button v-else class="primary" @click="showAnswer">重新加载答案</button>
              </template>
              <template v-else>
                <div class="tabs" role="tablist" aria-label="回答视角">
                  <button
                    v-for="name in views"
                    :id="`question-answer-tab-${name}`"
                    :key="name"
                    role="tab"
                    :aria-selected="view === name"
                    aria-controls="question-answer-panel"
                    :tabindex="view === name ? 0 : -1"
                    :class="{ on: view === name }"
                    @click="selectView(name)"
                    @keydown="onTabKeydown($event, name)"
                  >{{ labels[name] }}</button>
                </div>
                <QuestionAnswer
                  v-if="activeAnswer"
                  id="question-answer-panel"
                  role="tabpanel"
                  :aria-labelledby="`question-answer-tab-${view}`"
                  :content="activeAnswer"
                />
                <div class="practice-actions">
                  <b v-if="ratingError || ratingLoadError" role="alert" class="answer-error">{{ ratingLoadError || ratingError }}</b>
                  <b v-else aria-live="polite">
                    {{ ratingSaving ? '正在保存评分…' : confirmedRating ? '已标记为「' + RATING_LABELS[confirmedRating] + '」' : '这道题掌握得怎么样？' }}
                  </b>
                  <div :aria-busy="ratingSaving">
                    <button
                      v-for="(name, key) in RATING_LABELS"
                      :key="key"
                      type="button"
                      :class="[{ on: confirmedRating === key }, `rating-${key}`]"
                      :aria-pressed="confirmedRating === key"
                      @click="rate(key)"
                    >{{ name }}</button>
                  </div>
                  <small v-if="singleTabOnly">当前浏览器无法协调多页写入，请只在一个标签页评分。</small>
                  <button v-if="canGoNext" class="primary next" type="button" @click="openNext">下一题</button>
                  <a
                    v-else-if="practice?.articleUrl"
                    class="primary next"
                    :href="pendingRatings ? undefined : withBase(practice.articleUrl)"
                    :aria-disabled="pendingRatings"
                    target="_self"
                  >{{ pendingRatings ? '等待评分保存…' : '返回原文' }}</a>
                  <button v-else class="primary next" type="button" @click="close">
                    {{ practice?.kind === 'review' ? '结束复习' : practice?.kind === 'remaining' ? '结束练习' : '返回列表' }}
                  </button>
                </div>
              </template>
            </section>
            <nav v-if="relatedArticles.length" class="qb-related-reading" aria-label="关联阅读">
              <strong>关联阅读</strong>
              <!-- 让浏览器在当前标签页导航，避免 VitePress 保存滚动位置时覆盖抽屉历史标记。 -->
              <a
                v-for="article in relatedArticles"
                :key="article.id"
                :href="pendingRatings ? undefined : withBase(article.url)"
                :aria-disabled="pendingRatings"
                target="_self"
              >
                {{ article.title }}
                <small v-if="relatedArticles.some(other => other.id !== article.id && other.title === article.title)">
                  {{ article.url }}
                </small>
              </a>
            </nav>
            <details v-if="active.origin && active.origin !== 'interview'" class="source-section">
              <summary>{{ ORIGIN_LABELS[active.origin] }} · 编题依据</summary>
              <p class="source-notice">{{ active.basis }}</p>
            </details>
            <details v-else class="source-section">
              <summary>面试来源 · {{ active.sources.length }} 条</summary>
              <p class="source-notice">来源链接缺失时标记为“待核验”，公司和轮次信息仅供检索参考。</p>
              <article
                v-for="(source, index) in active.sources"
                :key="`${source.company}-${source.rawQuestion}`"
                class="source-card"
              >
                <header>
                  <strong>来源 {{ index + 1 }} · {{ source.company }}</strong>
                  <span>
                    <em>{{ sourceLabel(source, 'classification') }}</em>
                    <em :class="{ verified: source.url }">{{ source.url ? '已附链接' : '待核验' }}</em>
                  </span>
                </header>
                <div class="source-facts">
                  <span>{{ source.role }}</span>
                  <span v-for="round in source.rounds" :key="round">{{ round }}</span>
                  <span v-if="source.year">{{ source.year }} 年</span>
                  <span v-if="source.location">{{ source.location }}</span>
                </div>
                <b>采集到的原始问题</b>
                <blockquote>{{ source.rawQuestion }}</blockquote>
                <div
                  v-if="sourceRefs(source).questionBankIds.length || sourceRefs(source).probeIds.length"
                  class="source-facts source-refs"
                >
                  <span v-if="sourceRefs(source).questionBankIds.length">
                    关联题目 · {{ sourceRefs(source).questionBankIds.join('、') }}
                  </span>
                  <span v-if="sourceRefs(source).probeIds.length">
                    破冰卡 · {{ sourceRefs(source).probeIds.join('、') }}
                  </span>
                </div>
                <footer>
                  <span>{{ source.platform }} · {{ source.author }} · {{ source.sourceType }} · {{ source.transcription }}</span>
                  <a v-if="source.url" :href="source.url" target="_blank" rel="noopener noreferrer">查看原始来源</a>
                  <span v-else>原始链接暂未收录</span>
                </footer>
              </article>
            </details>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>
