<script setup lang="ts">
import { computed, inject } from 'vue'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import { RATING_LABELS, type QuestionRole } from '../lib/question-bank-client'
import { ORIGIN_LABELS } from '../lib/question-bank-origin.mjs'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankList must be used inside QuestionBank')

const { loading, items, message, pagedItems, page, pageCount, normalizedPageSize, ratings, active, open } = bank
const { roles, company, topic, activeTagLabel } = bank
const { ratingLoadError, failedRatingIds, searching, recoveryOptions, scrollToQuestionList } = bank
const ratingLabels = RATING_LABELS
const shortRoleLabels: Record<QuestionRole, string> = {
  hardware: '硬件',
  'embedded-linux': 'Linux',
  'embedded-mcu': 'MCU',
  fpga: 'FPGA'
}

// 单选岗位时列表已有统一范围。多选是并集，保留每道题实际命中的岗位。
const pagedCards = computed(() => pagedItems.value.map(item => {
  const matched = roles.value.length ? item.roles.filter(role => roles.value.includes(role)) : item.roles
  const others = item.companies.filter(name => name !== company.value)
  return {
    item,
    roleText: roles.value.length === 1 ? '' : matched.map(role => shortRoleLabels[role]).join(' / '),
    sourceText: item.origin && item.origin !== 'interview'
      ? ORIGIN_LABELS[item.origin]
      : (company.value && others.length ? '另有 ' : '') + others.join('、'),
    tags: item.tags.filter(label => label !== activeTagLabel.value).slice(0, 2)
  }
}))

function changePage(step: number, event: MouseEvent) {
  const next = page.value + step
  if (searching.value || next < 1 || next > pageCount.value) return
  page.value = next
  scrollToQuestionList(event.detail === 0)
}
</script>

<template>
  <p v-if="ratingLoadError" role="alert">{{ ratingLoadError }}</p>
  <div v-if="loading" class="empty">正在加载题库…</div>
  <div v-else-if="items.length" class="list" :aria-busy="searching">
    <button
      v-for="({ item, roleText, sourceText, tags }, index) in pagedCards"
      :key="item.id"
      :id="`qb-card-${item.id}`"
      type="button"
      class="card"
      :disabled="searching"
      :class="{ active: active?.id === item.id }"
      :aria-current="active?.id === item.id ? 'true' : undefined"
      @click="open(item, $event)"
    >
      <i class="index">{{ String((page - 1) * normalizedPageSize + index + 1).padStart(2, '0') }}</i>
      <span class="card-main">
        <strong>{{ item.question }}</strong>
        <span class="card-meta">
          <span class="depth" :class="`depth-${item.depth}`" :title="`难度 ${item.depth}`">{{ item.depth }}</span>
          <span v-if="failedRatingIds.has(item.id)" class="save-error">评分未保存</span>
          <span v-else-if="!ratingLoadError && Object.hasOwn(ratings, item.id)" class="rating-dot" :class="`rating-${ratings[item.id]}`">{{ ratingLabels[ratings[item.id]] }}</span>
          <span v-if="roleText" class="meta-text">{{ roleText }}</span>
          <span v-if="sourceText" class="meta-text">{{ sourceText }}</span>
          <span v-if="item.topic !== topic" class="meta-text" :class="{ 'meta-topic': roleText || sourceText }">{{ item.topic }}</span>
          <span v-for="label in tags" :key="label" class="meta-tag">#{{ label }}</span>
        </span>
      </span>
      <svg class="arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m6 3 5 5-5 5" />
      </svg>
    </button>
  </div>
  <div v-else-if="message || searching" class="empty" role="status">{{ message || '正在筛选…' }}</div>
  <div v-else class="empty" role="status">
    没有找到匹配题目，请调整关键词或筛选条件。
    <div v-if="recoveryOptions.length" class="recovery">
      <button v-for="option in recoveryOptions" :key="option.label" type="button" @click="option.clear">
        清除{{ option.label }} · 查看 {{ option.count }} 题
      </button>
    </div>
  </div>
  <nav v-if="pageCount > 1" class="pagination" aria-label="题目分页">
    <button type="button" :disabled="searching || page === 1" @click="changePage(-1, $event)">上一页</button>
    <span>第 {{ page }} / {{ pageCount }} 页</span>
    <button type="button" :disabled="searching || page === pageCount" @click="changePage(1, $event)">下一页</button>
  </nav>
</template>

<style scoped>
.list {
  border-top: 1px solid var(--qb-border);
  border-bottom: 1px solid var(--qb-border);
  background: transparent;
}

.card {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 16px;
  align-items: start;
  gap: 12px;
  width: 100%;
  padding: 16px 10px;
  color: var(--vp-c-text-1);
  text-align: left;
  transition: background-color 0.16s ease;
}

.card + .card {
  border-top: 1px solid var(--qb-border);
}

.card:hover {
  background: var(--qb-accent-tint);
}

.card:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: -2px;
}

.card.active {
  background: var(--qb-accent-soft);
  box-shadow: inset 3px 0 0 var(--vp-c-brand-1);
}

.card .index {
  color: var(--vp-c-text-2);
  font: 500 0.8125rem/24px var(--vp-font-family-mono);
}

.card:hover .index,
.card:hover .arrow,
.card.active .index,
.card.active .arrow {
  color: var(--qb-accent-strong);
}

.card-main {
  display: grid;
  gap: 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.card strong {
  color: var(--vp-c-text-1);
  font-size: 1rem;
  font-weight: 650;
  line-height: 1.5;
}

.card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-width: 0;
  color: var(--vp-c-text-2);
  font-size: 0.8125rem;
  line-height: 1.55;
}

.depth {
  flex: 0 0 auto;
  white-space: nowrap;
}

.rating-dot {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 600;
  white-space: nowrap;
}

.rating-dot::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.rating-mastered {
  color: var(--vp-c-green-1);
}

.rating-uncertain {
  color: var(--vp-c-yellow-1);
}

.rating-review,
.save-error {
  color: var(--vp-c-red-1);
}

.save-error {
  font-weight: 600;
  white-space: nowrap;
}

.meta-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.meta-tag {
  font-size: 0.75rem;
}

.arrow {
  width: 16px;
  height: 16px;
  align-self: center;
  color: var(--vp-c-text-3);
  transition: transform 0.16s ease, color 0.16s ease;
}

.card:hover .arrow {
  transform: translateX(2px);
}

.empty {
  padding: 36px 16px;
  color: var(--vp-c-text-2);
  font-size: 0.86rem;
  text-align: center;
}

.recovery {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}

.recovery button {
  padding: 6px 12px;
  border-radius: 99px;
  background: var(--qb-accent-soft);
  color: var(--qb-accent-strong);
  font-size: 0.8rem;
  cursor: pointer;
}

.card:disabled {
  cursor: progress;
}

.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: 14px 0 0;
  color: var(--vp-c-text-2);
  font-size: 0.76rem;
  font-variant-numeric: tabular-nums;
}

.pagination button {
  height: 30px;
  min-width: 30px;
  padding: 0 10px;
  border: 1px solid var(--qb-border);
  border-radius: 8px;
  background: var(--qb-surface);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.pagination button:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
  background: var(--qb-accent-tint);
  color: var(--qb-accent-strong);
}

.pagination button:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--vp-c-brand-1) 55%, transparent);
  outline-offset: 2px;
}

.pagination button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pagination > span {
  padding: 0 4px;
}

@media (max-width: 640px) {
  .card {
    grid-template-columns: 20px minmax(0, 1fr) 14px;
    gap: 6px;
    padding: 14px 0;
  }

  .arrow {
    width: 14px;
    height: 14px;
  }

  .card:hover .arrow {
    transform: none;
  }

  .card strong {
    font-size: 0.9375rem;
  }

  .card-meta {
    gap: 3px 8px;
    font-size: 0.76rem;
  }

  .meta-tag,
  .meta-topic {
    display: none;
  }

  .pagination {
    justify-content: space-between;
  }

  .pagination button {
    min-width: 74px;
    height: 40px;
  }
}
</style>
