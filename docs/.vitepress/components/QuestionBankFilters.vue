<script setup lang="ts">
import { inject, ref, watch } from 'vue'
import { QUESTION_ROLE_LABELS } from '../lib/question-bank-client'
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
  choiceCounts,
  searching,
  reviewItems,
  startReview,
  ratingLoadError,
  cluster,
  hardwareModules,
  clusterLabel,
  moduleLabels,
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
const tools = ref<HTMLElement | null>(null)
// 恢复深链时只滚动选项行，避免打断页面的滚动位置恢复。
watch([roles, topic, company, activeTagLabel, topicsExpanded, tagsExpanded, bank.loading], () => {
  for (const row of tools.value?.querySelectorAll<HTMLElement>('.filter-group > div') ?? []) {
    if (row.scrollWidth <= row.clientWidth) continue
    const selected = row.querySelector<HTMLElement>('button[aria-pressed="true"]')
    if (!selected) continue
    const bounds = row.getBoundingClientRect()
    const button = selected.getBoundingClientRect()
    if (button.left < bounds.left) row.scrollLeft += button.left - bounds.left
    else if (button.right > bounds.right) row.scrollLeft += button.right - bounds.right
  }
}, { flush: 'post' })
const onQueryInput = (event: Event) => {
  query.value = (event.target as HTMLInputElement).value
}
const onPageSizeInput = (event: Event) => {
  const input = event.currentTarget as HTMLInputElement
  // 允许先清空再键入，避免编辑过程中自动填入默认值。
  if (input.value) pageSize.value = input.valueAsNumber
}
const commitPageSize = (event: Event) => {
  const input = event.currentTarget as HTMLInputElement
  if (!input.value) pageSize.value = input.valueAsNumber
  // 越界输入可能仍映射到原值，Vue 此时不会重新渲染输入框。
  input.value = String(pageSize.value)
}
const toggleTopicsExpanded = () => {
  topicsExpanded.value = !topicsExpanded.value
}
const toggleTagsExpanded = () => {
  tagsExpanded.value = !tagsExpanded.value
}
</script>

<template>
  <div ref="tools" class="tools">
    <input
      :value="query"
      aria-label="搜索题目、公司、岗位或技术标签"
      placeholder="搜索题目、公司或技术标签，如 MIPI / 诺瓦星云"
      @input="onQueryInput"
    >
    <div id="filters-role" class="filter-group" role="group" aria-label="岗位筛选，多个岗位满足任意一个即可">
      <b>岗位</b>
      <div :class="{ expanded: roles.length > 1 }">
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
          :disabled="topic !== name && (searching || !choiceCounts.topics.has(name))"
          :class="{ on: topic === name }"
          @click="toggleTopic(name)"
        >{{ name }} <small>{{ choiceCounts.topics.get(name) ?? 0 }}</small></button>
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
          :disabled="company !== name && (searching || !choiceCounts.companies.has(name))"
          :title="`${name} · ${choiceCounts.companies.get(name) ?? 0} 题`"
          :class="{ on: company === name }"
          @click="toggleCompany(name)"
        >{{ name }}<small v-if="roles.length || topic || activeTagLabel || query || cluster || hardwareModules.length">{{
          choiceCounts.companies.get(name) ?? 0
        }}</small></button>
      </div>
    </div>
    <div id="filters-tag" class="filter-group" role="group" aria-label="技术标签筛选">
      <b>技术标签</b>
      <div :class="{ expanded: tagsExpanded }">
        <button type="button" :aria-pressed="!activeTagLabel" :class="{ on: !activeTagLabel }" @click="selectAllTag">全部</button>
        <button
          v-for="name in visibleTags"
          :key="name"
          type="button"
          :aria-pressed="activeTagLabel === name"
          :disabled="activeTagLabel !== name && (searching || !choiceCounts.tags.has(name))"
          :class="{ on: activeTagLabel === name }"
          @click="toggleTag(name)"
        >{{ name }} <small>{{ choiceCounts.tags.get(name) ?? 0 }}</small></button>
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
  <div v-if="cluster || hardwareModules.length" class="scope">
    <button v-if="cluster" type="button" :aria-label="'清除题组 ' + clusterLabel" @click="cluster = null">题组 · {{ clusterLabel }} ×</button>
    <button v-if="hardwareModules.length" type="button" :aria-label="'清除模块 ' + moduleLabels.join('、')" @click="hardwareModules = []">
      模块 · {{ moduleLabels.join('、') }} ×
    </button>
  </div>
  <div class="count" aria-live="polite" :aria-busy="searching">
    <b>共 {{ items.length }} 题 · 第 {{ page }} / {{ pageCount }} 页</b>
    <button v-if="items.length" id="qb-random" type="button" class="random" :disabled="searching" @click="openRandom">随机练习</button>
    <button
      v-if="reviewItems.length && !ratingLoadError"
      id="qb-review"
      type="button"
      class="review"
      :disabled="searching"
      title="按当前筛选范围，先复习「需要复习」，再复习「还模糊」"
      @click="startReview(reviewItems, $event)"
    >复习薄弱题 {{ reviewItems.length }}</button>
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
        @change="commitPageSize"
        @blur="commitPageSize"
      >
      题
    </label>
    <button v-if="hasActiveFilters" type="button" class="clear" @click="clear">清除筛选</button>
  </div>
</template>

<style scoped>
.tools {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 0 0 22px;
}

.tools input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  height: 38px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: var(--qb-surface);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 0.86rem;
  outline: 0;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.tools input::placeholder {
  color: var(--vp-c-text-2);
  opacity: 0.75;
}

.tools input:hover {
  border-color: var(--qb-border);
}

.tools input:focus {
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--vp-c-brand-1) 16%, transparent);
}

.filter-group {
  display: flex !important;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.filter-group > b {
  flex: 0 0 48px;
  padding-top: 5px;
  color: var(--vp-c-text-2);
  font-size: 0.74rem;
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
}

.filter-group > div {
  display: flex;
  flex: 1 1 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 4px;
  min-width: 0;
  max-width: 100%;
}

.tools button,
.count button {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 5px 9px;
  border: 1px solid transparent;
  border-radius: 99px;
  background: transparent;
  color: var(--vp-c-text-2);
  font: inherit;
  font-size: 0.8rem;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.tools button:disabled,
.count button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.tools button:not(:disabled, .on):hover {
  background: color-mix(in srgb, var(--vp-c-text-1) 6%, transparent);
  color: var(--vp-c-text-1);
}

.tools button:focus-visible,
.count button:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--vp-c-brand-1) 55%, transparent);
  outline-offset: 2px;
}

.tools button.on {
  background: var(--qb-accent-soft);
  color: var(--qb-accent-strong);
  font-weight: 600;
}

#filters-topic > div > button,
#filters-tag > div > button {
  flex: 0 0 auto;
}

@media (min-width: 641px) {
  #filters-topic > div > button {
    padding-inline: 4px;
  }
}

#filters-tag > div {
  align-items: center;
  gap: 2px 4px;
}

.tools button small {
  margin-left: 1px;
  color: inherit;
  font-size: 0.68rem;
  opacity: 0.65;
}

.tag-more {
  color: var(--vp-c-text-2);
  font-weight: 600;
}

.filter-help {
  margin: -4px 0 0 56px;
  color: var(--vp-c-text-2);
  font-size: 0.7rem;
}

.count {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 0 0 10px;
}

.count b {
  min-width: 0;
  color: var(--vp-c-text-1);
  font-size: 0.8rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.count button {
  padding: 4px 10px;
  font-size: 0.76rem;
}

.scope {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: -8px 0 12px;
}

.scope button,
.count .review {
  padding: 4px 10px;
  border: 1px solid var(--qb-border);
  border-radius: 99px;
  font-size: 0.76rem;
  color: var(--qb-accent-strong);
  overflow-wrap: anywhere;
  cursor: pointer;
}

.scope button:hover,
.count .review:hover {
  background: var(--qb-accent-tint);
}

.count .random {
  background: var(--qb-accent-soft);
  color: var(--qb-accent-strong);
  font-weight: 600;
}

.count .random:hover {
  background: color-mix(in srgb, var(--vp-c-brand-1) 20%, transparent);
  color: var(--qb-accent-strong);
}

.count .clear {
  padding: 4px 4px;
  color: var(--vp-c-text-2);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}

.count .clear:hover {
  background: transparent;
  color: var(--qb-accent-strong);
}

.page-size {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  color: var(--vp-c-text-2);
  font-size: 0.76rem;
  white-space: nowrap;
}

.page-size input {
  width: 40px;
  height: 26px;
  padding: 0 4px;
  border: 1px solid var(--qb-border);
  border-radius: 6px;
  background: var(--qb-surface);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 0.76rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
  outline: 0;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.page-size input:hover {
  border-color: var(--qb-border-strong);
}

.page-size input:focus {
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--vp-c-brand-1) 16%, transparent);
}

.page-size input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 640px) {
  .tools {
    gap: 6px;
    padding: 0 0 14px;
  }

  .filter-group {
    display: grid !important;
    grid-template-columns: 52px minmax(0, 1fr);
    gap: 4px;
  }

  .filter-group > b {
    padding: 5px 0 0;
  }

  .filter-group > div {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .filter-group > div::-webkit-scrollbar {
    display: none;
  }

  .filter-group > div.expanded {
    flex-wrap: wrap;
    overflow: visible;
  }

  .filter-help {
    margin-left: 56px;
  }

  .count {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 0 0 10px;
  }

  .count b {
    flex: 1 1 100%;
  }

  .page-size {
    margin-left: 0;
  }

  .count .clear {
    margin-left: auto;
  }
}
</style>
