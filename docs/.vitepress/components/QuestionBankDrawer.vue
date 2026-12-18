<script setup lang="ts">
import { defineAsyncComponent, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import {
  CLASSIFICATION_LABELS,
  QUESTION_ROLE_LABELS,
  RATING_LABELS,
  type QuestionSource
} from '../lib/question-bank-client'

const QuestionAnswer = defineAsyncComponent(() => import('./QuestionAnswer.vue'))

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankDrawer must be used inside QuestionBank')

const {
  active,
  answerShown,
  answerLoading,
  answerError,
  view,
  views,
  activeAnswer,
  ratings,
  close,
  show,
  rate,
  openNext,
  onTabKeydown
} = bank

const labels = QUESTION_ROLE_LABELS
const panel = ref<HTMLElement | null>(null)
let previousBodyOverflow = ''
let previousBodyPaddingRight = ''
let scrollLocked = false

function lockPageScroll(locked: boolean) {
  if (typeof document === 'undefined') return
  if (locked) {
    if (scrollLocked) return
    scrollLocked = true
    previousBodyOverflow = document.body.style.overflow
    previousBodyPaddingRight = document.body.style.paddingRight
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`
  } else {
    if (!scrollLocked) return
    scrollLocked = false
    document.body.style.overflow = previousBodyOverflow
    document.body.style.paddingRight = previousBodyPaddingRight
  }
}

function focusablePanelElements() {
  return panel.value
    ? [...panel.value.querySelectorAll<HTMLElement>('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
      .filter((element) => !element.hasAttribute('disabled') && element.getClientRects().length)
    : []
}

function onKeydown(event: KeyboardEvent) {
  if (!active.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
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

watch(active, (question) => {
  lockPageScroll(Boolean(question))
  if (question) nextTick(() => panel.value?.focus())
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
          <button class="x" aria-label="关闭题目详情" @click="close">×</button>
          <p>QUESTION / {{ active.id }}</p>
          <h2 id="question-drawer-title">{{ active.question }}</h2>
          <div class="question-context">
            <div><b>所属专题</b><span>{{ active.topic }}</span></div>
            <div><b>适用岗位</b><span>{{ active.roles.map((role) => labels[role]).join('、') }}</span></div>
            <div><b>技术标签</b><span>{{ active.tags.join('、') }}</span></div>
            <div><b>回答视角</b><span>{{ active.answerViews.length }} 个</span></div>
          </div>
          <section class="recall-section">
            <p>{{ answerShown ? '参考回答' : '主动回忆' }}</p>
            <template v-if="!answerShown">
              <span>先给出直接结论，再说明判断依据、实施步骤和验证方法。</span>
              <button class="primary" @click="show">查看参考回答</button>
            </template>
            <span v-else-if="answerLoading">正在加载答案…</span>
            <template v-else-if="answerError">
              <span class="answer-error">{{ answerError }}</span>
              <button class="primary" @click="show">重新加载答案</button>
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
                <b>这道题掌握得怎么样？</b>
                <div>
                  <button
                    v-for="(name, key) in RATING_LABELS"
                    :key="key"
                    type="button"
                    :class="{ on: ratings[active.id] === key }"
                    :aria-pressed="ratings[active.id] === key"
                    @click="rate(key)"
                  >{{ name }}</button>
                </div>
                <button class="primary next" type="button" @click="openNext">下一题</button>
              </div>
            </template>
          </section>
          <details class="source-section">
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
                  <em :class="{ verified: source.url }">{{ source.url ? '已核验' : '待核验' }}</em>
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
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.practice-actions{display:grid;gap:12px;margin-top:24px;padding-top:20px;border-top:1px solid var(--vp-c-divider)}.practice-actions>b{font-size:.86rem}.practice-actions>div{display:flex;flex-wrap:wrap;gap:8px}.practice-actions button:not(.primary){padding:7px 11px;border:1px solid var(--vp-c-divider);border-radius:99px;background:transparent;color:var(--vp-c-text-2);cursor:pointer}.practice-actions button.on{border-color:var(--vp-c-brand-1);background:color-mix(in srgb,var(--vp-c-brand-1) 14%,transparent);color:var(--vp-c-brand-1);font-weight:650}.practice-actions .next{margin-top:2px}.source-section{margin-top:22px}.source-section>summary{cursor:pointer;color:var(--vp-c-text-1);font-weight:700}.source-notice{margin:18px 0 0!important;color:var(--vp-c-text-2)!important;font:inherit!important;font-size:.82rem!important;letter-spacing:0!important}.source-card header>span{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}.source-card header em+em{background:color-mix(in srgb,#b7791f 12%,transparent);color:#9a6700}.source-card header em.verified{background:color-mix(in srgb,var(--vp-c-brand-1) 13%,transparent);color:var(--vp-c-brand-1)}.source-refs{margin:0 0 18px}.mask{position:fixed;z-index:1000;inset:0;display:flex;justify-content:flex-end;background:#06100c66;backdrop-filter:blur(3px)}aside{position:relative;width:min(700px,100%);min-height:100%;padding:56px clamp(24px,5vw,64px);overflow:auto;background:var(--vp-c-bg);outline:0}aside h2{font-size:clamp(1.55rem,2.6vw,2.35rem);line-height:1.25}.x{position:absolute;top:17px;right:21px;border:1px solid var(--vp-c-divider);border-radius:50%;background:var(--vp-c-bg);font-size:1.5rem;cursor:pointer}.meta{margin:22px 0}.meta span{padding:5px 8px;background:var(--vp-c-bg-soft);font:.72rem var(--vp-font-family-mono)}.mask section{padding:25px;border:1px solid #20a87b44;border-radius:14px}.mask section>span{display:block;line-height:1.75;color:var(--vp-c-text-2)}.primary{display:block;margin-top:20px;padding:11px 17px;border:0;border-radius:7px;background:#178665;color:white;cursor:pointer}.tabs{margin:15px 0;border-bottom:1px solid var(--vp-c-divider);padding-bottom:10px}.drawer-enter-active,.drawer-leave-active{transition:opacity .24s}.drawer-enter-active aside,.drawer-leave-active aside{transition:transform .28s}.drawer-enter-from,.drawer-leave-to{opacity:0}.drawer-enter-from aside,.drawer-leave-to aside{transform:translateX(100%)}.mask>aside{width:min(700px,100%);padding:56px clamp(24px,5vw,64px);background:var(--vp-c-bg);border:0}.mask>aside h2{font-size:clamp(1.55rem,2.6vw,2.35rem)}@media(max-width:640px){.source-card header>span{justify-content:flex-start}.mask>aside{padding:64px 22px 32px}aside{padding:64px 22px 32px}}
</style>
