<script setup lang="ts">
import { computed, inject } from 'vue'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import { QUESTION_ROLE_LABELS } from '../lib/question-bank-client'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankContext must be used inside QuestionBank')

const {
  questions,
  companies,
  totalTags,
  hasActiveFilters,
  activeFilterQuery,
  activeFilterRoles,
  topic,
  company,
  activeTagLabel,
  ratings,
  ratingLoadError,
  clear
} = bank

const labels = QUESTION_ROLE_LABELS

const ratingCounts = computed(() => {
  const counts = { mastered: 0, uncertain: 0, review: 0 }
  for (const question of questions.value) {
    const rating = ratings.value[question.id]
    if (rating && rating in counts) counts[rating] += 1
  }
  return counts
})

const practicedCount = computed(() =>
  ratingCounts.value.mastered + ratingCounts.value.uncertain + ratingCounts.value.review
)

const unpracticedCount = computed(() => Math.max(0, questions.value.length - practicedCount.value))

function percent(count: number) {
  return questions.value.length ? Math.round((count / questions.value.length) * 100) : 0
}
</script>

<template>
  <aside class="context-aside" aria-label="页面上下文与题库概览">
    <p class="context-eyebrow">页面上下文</p>
    <section class="context-section">
      <div class="context-head">
        <h2>当前筛选</h2>
        <button v-if="hasActiveFilters" type="button" class="context-clear" @click="clear">一键清空</button>
      </div>
      <div v-if="hasActiveFilters" class="context-filter-groups">
        <div v-if="activeFilterQuery" class="context-filter-group">
          <b>关键词</b>
          <div class="context-tags"><span>{{ activeFilterQuery }}</span></div>
        </div>
        <div v-if="activeFilterRoles.length" class="context-filter-group">
          <b>岗位 · 满足任意一个</b>
          <div class="context-tags"><span v-for="r in activeFilterRoles" :key="r">{{ labels[r] }}</span></div>
        </div>
        <div v-if="topic" class="context-filter-group">
          <b>专题</b>
          <div class="context-tags"><span>{{ topic }}</span></div>
        </div>
        <div v-if="company" class="context-filter-group">
          <b>公司</b>
          <div class="context-tags"><span>{{ company }}</span></div>
        </div>
        <div v-if="activeTagLabel" class="context-filter-group">
          <b>技术标签</b>
          <div class="context-tags"><span>#{{ activeTagLabel }}</span></div>
        </div>
      </div>
      <p v-else class="context-empty">未设置筛选条件，当前显示全部题目。</p>
    </section>

    <section class="context-section">
      <h2>题库概览</h2>
      <dl>
        <div><dt>题目</dt><dd>{{ questions.length }}</dd></div>
        <div><dt>已练习</dt><dd>{{ ratingLoadError ? '未知' : practicedCount }}</dd></div>
        <div><dt>岗位方向</dt><dd>{{ Object.keys(labels).length }}</dd></div>
        <div><dt>公司</dt><dd>{{ companies.length }}</dd></div>
        <div><dt>技术标签</dt><dd>{{ totalTags }}</dd></div>
      </dl>
    </section>

    <section v-if="!ratingLoadError" class="context-section">
      <div class="context-head">
        <h2>复习进度</h2>
        <span class="progress-pct">{{ percent(practicedCount) }}%</span>
      </div>
      <div
        class="progress-bar"
        role="img"
        :aria-label="`已掌握 ${ratingCounts.mastered} 道，还模糊 ${ratingCounts.uncertain} 道，需要复习 ${ratingCounts.review} 道，未练习 ${unpracticedCount} 道`"
      >
        <span
          v-if="ratingCounts.mastered"
          class="seg mastered"
          :style="{ width: `${percent(ratingCounts.mastered)}%` }"
        />
        <span
          v-if="ratingCounts.uncertain"
          class="seg uncertain"
          :style="{ width: `${percent(ratingCounts.uncertain)}%` }"
        />
        <span
          v-if="ratingCounts.review"
          class="seg review"
          :style="{ width: `${percent(ratingCounts.review)}%` }"
        />
        <span
          v-if="unpracticedCount"
          class="seg unpracticed"
          :style="{ width: `${percent(unpracticedCount)}%` }"
        />
      </div>
      <ul class="progress-legend">
        <li><i class="dot mastered"></i><span>已掌握</span><b>{{ ratingCounts.mastered }}</b></li>
        <li><i class="dot uncertain"></i><span>还模糊</span><b>{{ ratingCounts.uncertain }}</b></li>
        <li><i class="dot review"></i><span>需要复习</span><b>{{ ratingCounts.review }}</b></li>
        <li><i class="dot unpracticed"></i><span>未练习</span><b>{{ unpracticedCount }}</b></li>
      </ul>
    </section>
  </aside>
</template>

<style scoped>
.context-aside {
  position: sticky;
  top: calc(var(--vp-nav-height) + 16px);
  min-width: 0;
  padding: 2px 0 0;
  border: 0;
  background: transparent;
}

.context-eyebrow {
  margin: 0 0 14px;
  color: var(--vp-c-text-2);
  font: 700 0.62rem var(--vp-font-family-mono);
  letter-spacing: 0.12em;
}

.context-section {
  padding: 0;
}

.context-section + .context-section {
  margin-top: 20px;
}

.context-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.context-aside h2 {
  margin: 0 0 7px;
  color: var(--vp-c-text-1);
  font-size: 0.76rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.4;
}

.context-head h2 {
  margin: 0;
}

.context-clear {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--qb-accent-strong);
  font: inherit;
  font-size: 0.68rem;
  line-height: 1.5;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 2px;
  cursor: pointer;
  white-space: nowrap;
}

.context-clear:hover {
  color: var(--vp-c-brand-1);
}

.context-clear:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--vp-c-brand-1) 55%, transparent);
  outline-offset: 2px;
}

.context-empty {
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 0.72rem;
  line-height: 1.55;
}

.context-filter-groups {
  display: grid;
  gap: 8px;
}

.context-filter-group {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.context-filter-group > b {
  color: var(--vp-c-text-2);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.context-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  min-width: 0;
  max-width: 100%;
}

.context-tags span {
  box-sizing: border-box;
  max-width: 100%;
  padding: 0;
  border-radius: 0;
  background: transparent;
  color: var(--vp-c-text-1);
  font-size: 0.74rem;
  font-weight: 500;
  line-height: 1.5;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.context-tags span + span::before {
  content: '·';
  margin: 0 4px;
  color: var(--vp-c-text-3);
  font-weight: 400;
}

.context-aside dl {
  display: grid;
  gap: 7px;
  margin: 0;
}

.context-aside dl div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.context-aside dt {
  color: var(--vp-c-text-2);
  font-size: 0.74rem;
}

.context-aside dd {
  margin: 0;
  color: var(--vp-c-text-1);
  font: 600 0.76rem var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
}

.progress-pct {
  color: var(--qb-accent-strong);
  font: 700 0.72rem var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
}

.progress-bar {
  display: flex;
  height: 6px;
  margin: 7px 0 9px;
  overflow: hidden;
  border-radius: 99px;
  background: color-mix(in srgb, var(--vp-c-text-3) 18%, transparent);
}

.seg {
  display: block;
  height: 100%;
  min-width: 0;
}

.seg.mastered,
.dot.mastered {
  background: var(--vp-c-green-1);
}

.seg.uncertain,
.dot.uncertain {
  background: var(--vp-c-yellow-1);
}

.seg.review,
.dot.review {
  background: var(--vp-c-red-1);
}

.seg.unpracticed,
.dot.unpracticed {
  background: color-mix(in srgb, var(--vp-c-text-3) 60%, transparent);
}

.progress-legend {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.progress-legend li {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 0.66rem;
  line-height: 1.5;
}

.progress-legend .dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.progress-legend b {
  margin-left: auto;
  color: var(--vp-c-text-1);
  font: 600 0.68rem var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 1100px) {
  .context-aside {
    display: none;
  }
}
</style>
