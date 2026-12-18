<script setup lang="ts">
import { inject } from 'vue'
import { QUESTION_ROLE_KEYS, QUESTION_ROLE_LABELS } from '../lib/question-bank-client'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankFilters must be used inside QuestionBank')

const {
  query,
  roles,
  company,
  topic,
  activeTagLabel,
  companies,
  visibleTopics,
  remainingTopicCount,
  visibleTags,
  remainingTagCount,
  tagsExpanded,
  topicsExpanded,
  items,
  reviewedCount,
  page,
  pageCount,
  pageSize,
  hasActiveFilters,
  clear,
  openRandom,
  toggle,
  selectAllRoles,
  toggleCompany,
  selectAllCompany,
  toggleTopic,
  selectAllTopic,
  toggleTag,
  selectAllTag
} = bank

const labels = QUESTION_ROLE_LABELS
const allRolesSelected = () => roles.value.length === 0
const tagCount = (name: string) => bank.availableTagCounts.value.get(name)
const onQueryInput = (event: Event) => {
  query.value = (event.target as HTMLInputElement).value
}
const onPageSizeInput = (event: Event) => {
  pageSize.value = (event.target as HTMLInputElement).valueAsNumber
}
const toggleTopicsExpanded = () => {
  topicsExpanded.value = !topicsExpanded.value
}
const toggleTagsExpanded = () => {
  tagsExpanded.value = !tagsExpanded.value
}
</script>

<template>
  <div class="tools">
    <input
      :value="query"
      aria-label="搜索题目、公司、岗位或技术标签"
      placeholder="搜索题目、公司或技术标签，如 MIPI / 诺瓦星云"
      @input="onQueryInput"
    >
    <div id="filters-role" class="filter-group" role="group" aria-label="岗位筛选，多个岗位满足任意一个即可">
      <b>岗位</b>
      <div>
        <button type="button" :aria-pressed="allRolesSelected()" :class="{ on: allRolesSelected() }" @click="selectAllRoles">全部</button>
        <button
          v-for="(name, key) in labels"
          :key="key"
          type="button"
          :aria-pressed="roles.includes(key)"
          :class="{ on: roles.includes(key) }"
          @click="toggle(key)"
        >{{ name }}</button>
      </div>
    </div>
    <span v-if="roles.length > 1" class="filter-help">所选岗位满足任意一个即可</span>
    <div id="filters-topic" class="filter-group" role="group" aria-label="专题筛选">
      <b>专题</b>
      <div :class="{ expanded: topicsExpanded }">
        <button type="button" :aria-pressed="!topic" :class="{ on: !topic }" @click="selectAllTopic">全部</button>
        <button
          v-for="name in visibleTopics"
          :key="name"
          type="button"
          :aria-pressed="topic === name"
          :class="{ on: topic === name }"
          @click="toggleTopic(name)"
        >{{ name }}</button>
        <button
          v-if="remainingTopicCount > 0"
          class="topic-more tag-more"
          type="button"
          :aria-expanded="topicsExpanded"
          @click="toggleTopicsExpanded"
        >
          <span v-if="!topicsExpanded">更多 {{ remainingTopicCount }}</span>
          <span v-else>收起</span>
        </button>
      </div>
    </div>
    <div id="filters-company" class="filter-group" role="group" aria-label="公司筛选">
      <b>公司</b>
      <div>
        <button type="button" :aria-pressed="!company" :class="{ on: !company }" @click="selectAllCompany">全部</button>
        <button
          v-for="name in companies"
          :key="name"
          type="button"
          :aria-pressed="company === name"
          :class="{ on: company === name }"
          @click="toggleCompany(name)"
        >{{ name }}</button>
      </div>
    </div>
    <div id="filters-tag" class="filter-group" role="group" aria-label="技术标签筛选">
      <b>技术标签</b>
      <div>
        <button type="button" :aria-pressed="!activeTagLabel" :class="{ on: !activeTagLabel }" @click="selectAllTag">全部</button>
        <button
          v-for="name in visibleTags"
          :key="name"
          type="button"
          :aria-pressed="activeTagLabel === name"
          :class="{ on: activeTagLabel === name }"
          @click="toggleTag(name)"
        >{{ name }} <small>{{ tagCount(name) }}</small></button>
        <button
          v-if="remainingTagCount > 0"
          class="tag-more"
          type="button"
          :aria-expanded="tagsExpanded"
          @click="toggleTagsExpanded"
        >
          <span v-if="!tagsExpanded">更多 {{ remainingTagCount }}</span>
          <span v-else>收起</span>
        </button>
      </div>
    </div>
  </div>
  <div class="count" aria-live="polite">
    <b>{{ items.length }} 道题目 · 已练习 {{ reviewedCount }} 道 · 第 {{ page }} / {{ pageCount }} 页</b>
    <button v-if="items.length" type="button" class="random" @click="openRandom">随机练习</button>
    <label class="page-size" for="question-page-size">
      每页
      <input
        id="question-page-size"
        :value="pageSize"
        aria-label="每页题目数量"
        type="number"
        min="1"
        max="100"
        inputmode="numeric"
        @input="onPageSizeInput"
      >
      题
    </label>
    <button v-if="hasActiveFilters" type="button" @click="clear">清除筛选</button>
  </div>
</template>

<style scoped>
.tools{display:grid;gap:6px;min-width:0;padding:12px 0 6px}.tools input{width:100%;min-width:0;box-sizing:border-box;height:50px;padding:0 15px;border:1px solid var(--vp-c-divider);border-radius:12px;background:var(--vp-c-bg-soft);color:var(--vp-c-text-1);font:inherit}.filter-group{display:flex!important;align-items:flex-start;gap:10px;min-width:0}.filter-group>b{flex:0 0 62px;padding-top:8px;color:var(--vp-c-text-2);font-size:.76rem}.filter-group>div{display:flex;flex:1 1 0;flex-wrap:wrap;gap:8px;min-width:0;max-width:100%}.tools div{display:flex;flex-wrap:wrap;gap:7px}.tools button,.count button{padding:7px 10px;border:1px solid var(--vp-c-divider);border-radius:99px;background:transparent;color:var(--vp-c-text-2);cursor:pointer;font:inherit;font-size:.82rem}.tools button:hover{border-color:var(--vp-c-brand-1);color:var(--vp-c-brand-1)}.tools button:focus-visible{outline:2px solid color-mix(in srgb,var(--vp-c-brand-1) 45%,transparent);outline-offset:2px}.tools button.on{border-color:var(--vp-c-brand-1);background:color-mix(in srgb,var(--vp-c-brand-1) 15%,transparent);color:var(--vp-c-brand-1)}.filter-group>div>button:first-child.on{border-color:color-mix(in srgb,var(--vp-c-brand-1) 55%,var(--vp-c-divider));background:color-mix(in srgb,var(--vp-c-brand-1) 10%,transparent);color:var(--vp-c-brand-1);font-weight:500}.filter-group>div>button:not(:first-child).on{border-color:var(--vp-c-brand-1);background:color-mix(in srgb,var(--vp-c-brand-1) 18%,transparent);color:var(--vp-c-brand-1);font-weight:600}#filters-role>b,#filters-topic>b{color:var(--vp-c-text-1);font-weight:700}#filters-company>b,#filters-tag>b{color:var(--vp-c-text-2);font-size:.73rem;font-weight:600}.tag-more{border-style:dashed;color:var(--vp-c-text-2);font-weight:600}.tag-more:hover{border-color:var(--vp-c-brand-1);color:var(--vp-c-brand-1)}.count{display:flex;justify-content:space-between;align-items:center;gap:10px;min-width:0;padding:12px 0}.count b{min-width:0;font-size:.95rem}.count button{padding:5px 9px;font-size:.76rem;white-space:nowrap}.filter-help{margin:-2px 0 2px 72px;color:var(--vp-c-text-3);font-size:.72rem}.tools button small{margin-left:3px;color:inherit;opacity:.7}.count .random{border-color:var(--vp-c-brand-1);color:var(--vp-c-brand-1);font-weight:650}.page-size{display:flex;align-items:center;gap:5px;margin-left:auto;margin-right:8px;color:var(--vp-c-text-2);font-size:.78rem;white-space:nowrap}.page-size input{width:48px;height:30px;padding:0 6px;border:1px solid var(--vp-c-divider);border-radius:7px;background:var(--vp-c-bg-soft);color:var(--vp-c-text-1);font:inherit;text-align:center;outline:0;transition:border-color .15s,box-shadow .15s}.page-size input:hover{border-color:var(--vp-c-brand-1)}.page-size input:focus{border-color:var(--vp-c-brand-1);box-shadow:0 0 0 3px color-mix(in srgb,var(--vp-c-brand-1) 18%,transparent)}.page-size input:disabled{opacity:.5;cursor:not-allowed}
@media(max-width:640px){.filter-help{margin-left:0}.tools{gap:9px}.filter-group{display:block!important}.filter-group>b{display:block;padding:0 0 8px}.filter-group>div{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden}.tools button{white-space:nowrap}.count{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 10px}.count>b{grid-column:1/-1}.page-size{grid-column:1;margin:0}.count>button{grid-column:2;margin:0;justify-self:end;white-space:nowrap}}
</style>
