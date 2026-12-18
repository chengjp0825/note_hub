<script setup lang="ts">
import { inject } from 'vue'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import { QUESTION_ROLE_LABELS } from '../lib/question-bank-client'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankContext must be used inside QuestionBank')

const {
  questions,
  totalReviewedCount,
  companies,
  totalTags,
  hasActiveFilters,
  activeFilterQuery,
  activeFilterRoles,
  topic,
  company,
  activeTagLabel
} = bank

const labels = QUESTION_ROLE_LABELS
</script>

<template>
  <aside class="context-aside">
    <p>页面上下文</p>
    <div v-if="hasActiveFilters" class="context-filter">
      <h2>当前筛选</h2>
      <div class="context-filter-groups">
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
    </div>
    <h2>题库概览</h2>
    <dl>
      <div><dt>题目</dt><dd>{{ questions.length }}</dd></div>
      <div><dt>已练习</dt><dd>{{ totalReviewedCount }}</dd></div>
      <div><dt>岗位方向</dt><dd>{{ Object.keys(labels).length }}</dd></div>
      <div><dt>公司</dt><dd>{{ companies.length }}</dd></div>
      <div><dt>技术标签</dt><dd>{{ totalTags }}</dd></div>
    </dl>
  </aside>
</template>

<style scoped>
.context-aside{position:sticky;top:calc(var(--vp-nav-height) + 48px);width:auto;min-height:0;padding:28px 0 0 22px;overflow:visible;background:transparent;border-left:1px solid var(--vp-c-divider);outline:0}.context-aside>p{margin:0 0 8px}.context-filter{padding-bottom:2px}.context-aside h2{margin:24px 0 10px;font-size:.78rem;letter-spacing:.04em;color:var(--vp-c-text-1)}.context-aside dl{display:grid;gap:9px;margin:0}.context-aside dl div{display:flex;justify-content:space-between;gap:12px}.context-aside dt{color:var(--vp-c-text-2);font-size:.78rem}.context-aside dd{margin:0;color:var(--vp-c-text-1);font:700 .82rem var(--vp-font-family-mono)}.context-filter-groups{display:grid;gap:12px;padding:2px 0 4px}.context-filter-group{display:grid;gap:5px;min-width:0}.context-filter-group>b{color:var(--vp-c-text-3);font-size:.68rem;font-weight:600;letter-spacing:.04em}.context-tags{display:flex;flex-wrap:wrap;gap:6px;min-width:0;max-width:100%}.context-tags span{box-sizing:border-box;max-width:100%;padding:4px 7px;border-radius:6px;background:var(--vp-c-bg-soft);color:var(--vp-c-text-2);font-size:.72rem;overflow-wrap:anywhere;word-break:break-word}.context-filter h2{margin-top:0}@media(max-width:1100px){.context-aside{display:none}}
</style>
