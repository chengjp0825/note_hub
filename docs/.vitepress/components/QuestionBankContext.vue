<script setup lang="ts">
import { inject } from 'vue'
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
  clusterLabel,
  moduleLabels,
  ratingCounts,
  totalReviewedCount: practicedCount,
  unpracticedCount,
  percent,
  ratingLoadError,
  clear
} = bank

const labels = QUESTION_ROLE_LABELS

function clearFilters() {
  clear()
  // 右栏会随条件清空一起消失，键盘用户可以从常驻按钮继续调整筛选。
  document.querySelector<HTMLButtonElement>('.bank .filter-toggle')?.focus()
}
</script>

<template>
  <aside class="context-aside" aria-label="页面上下文与题库概览">
    <section v-if="hasActiveFilters" class="context-section">
      <div class="context-head">
        <h2>当前筛选</h2>
        <button type="button" class="context-clear" @click="clearFilters">清除筛选</button>
      </div>
      <div class="context-filter-groups">
        <div v-if="activeFilterQuery" class="context-filter-group">
          <b>关键词</b>
          <div class="context-tags"><span>{{ activeFilterQuery }}</span></div>
        </div>
        <div v-if="activeFilterRoles.length" class="context-filter-group">
          <b>岗位{{ activeFilterRoles.length > 1 ? ' · 任一' : '' }}</b>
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
        <div v-if="clusterLabel" class="context-filter-group">
          <b>题组</b>
          <div class="context-tags"><span>{{ clusterLabel }}</span></div>
        </div>
        <div v-if="moduleLabels.length" class="context-filter-group">
          <b>模块{{ moduleLabels.length > 1 ? ' · 任一' : '' }}</b>
          <div class="context-tags"><span v-for="(name, i) in moduleLabels" :key="i">{{ name }}</span></div>
        </div>
      </div>
    </section>

    <section v-if="!ratingLoadError" class="context-section">
      <div class="context-head">
        <h2>全库练习进度</h2>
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
          :style="{ flexGrow: ratingCounts.mastered }"
        />
        <span
          v-if="ratingCounts.uncertain"
          class="seg uncertain"
          :style="{ flexGrow: ratingCounts.uncertain }"
        />
        <span
          v-if="ratingCounts.review"
          class="seg review"
          :style="{ flexGrow: ratingCounts.review }"
        />
        <span
          v-if="unpracticedCount"
          class="seg unpracticed"
          :style="{ flexGrow: unpracticedCount }"
        />
      </div>
      <ul class="progress-legend">
        <li><i class="dot mastered"></i><span>已掌握</span><b>{{ ratingCounts.mastered }}</b></li>
        <li><i class="dot uncertain"></i><span>还模糊</span><b>{{ ratingCounts.uncertain }}</b></li>
        <li><i class="dot review"></i><span>需要复习</span><b>{{ ratingCounts.review }}</b></li>
        <li><i class="dot unpracticed"></i><span>未练习</span><b>{{ unpracticedCount }}</b></li>
      </ul>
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
  </aside>
</template>

<style scoped>
.context-aside {
  position: sticky;
  top: calc(var(--vp-nav-height) + 24px);
  min-width: 0;
  padding: 6px 0 0 23px;
  border-left: 1px solid var(--qb-border);
}

.context-section + .context-section {
  margin-top: 24px;
  border-top: 1px solid var(--qb-border);
  padding-top: 20px;
}

.context-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.context-aside h2 {
  margin: 0;
  padding: 0;
  border: 0;
  color: var(--vp-c-text-1);
  font-size: 0.92rem;
  font-weight: 650;
  letter-spacing: 0;
  line-height: 1.5;
}

.context-clear {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--qb-accent-strong);
  font: inherit;
  font-size: 0.8125rem;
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

.context-filter-groups {
  display: grid;
  gap: 9px;
  margin-top: 14px;
}

.context-filter-group {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.context-filter-group > b {
  color: var(--vp-c-text-2);
  font-size: 0.75rem;
  font-weight: 400;
}

.context-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  min-width: 0;
  max-width: 100%;
}

.context-tags span {
  max-width: 100%;
  color: var(--vp-c-text-1);
  font-size: 0.84rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.context-tags span + span::before {
  content: '·';
  margin: 0 4px;
  color: var(--vp-c-text-3);
  font-weight: 400;
}

.context-aside dl {
  display: grid;
  gap: 10px;
  margin: 14px 0 0;
}

.context-aside dl div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.context-aside dt {
  color: var(--vp-c-text-2);
  font-size: 0.82rem;
  line-height: 1.5;
}

.context-aside dd {
  margin: 0;
  color: var(--vp-c-text-1);
  font: 500 0.82rem/1.5 var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
}

.progress-pct {
  color: var(--qb-accent-strong);
  font: 600 0.9rem/1.5 var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
}

.progress-bar {
  display: flex;
  height: 7px;
  margin: 14px 0;
  overflow: hidden;
  border-radius: 99px;
  background: var(--qb-surface-2);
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
  background: var(--vp-c-divider);
}

.progress-legend {
  display: grid;
  gap: 9px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.progress-legend li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 0.82rem;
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
  font: 500 0.82rem/1.5 var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 1100px) {
  .context-aside {
    display: none;
  }
}
</style>
