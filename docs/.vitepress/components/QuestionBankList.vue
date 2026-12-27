<script setup lang="ts">
import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import { QUESTION_ROLE_LABELS, RATING_LABELS } from '../lib/question-bank-client'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankList must be used inside QuestionBank')

const { loading, items, message, pagedItems, page, pageCount, normalizedPageSize, ratings, active, open } = bank

const ratingLabels = RATING_LABELS
const { ratingLoadError } = bank
const shortRoleLabels: Record<string, string> = {
  hardware: '硬件',
  'embedded-linux': '嵌入式 Linux',
  'embedded-mcu': '嵌入式 MCU',
  fpga: 'FPGA'
}

const scroll = ref<HTMLElement | null>(null)
const virtualizer = useVirtualizer(computed(() => ({
  count: pagedItems.value.length,
  getScrollElement: () => scroll.value,
  estimateSize: () => 98,
  overscan: 4
})))
const virtualItems = computed(() => virtualizer.value.getVirtualItems())
const safeVirtualItems = computed(() => virtualItems.value.filter((row) => row && pagedItems.value[row.index]))
const totalSize = computed(() => virtualizer.value.getTotalSize())

function roleSummary(roles: string[]) {
  return roles
    .map((role) => shortRoleLabels[role] || QUESTION_ROLE_LABELS[role as keyof typeof QUESTION_ROLE_LABELS] || role)
    .join(' / ')
}

function depthClass(depth: string) {
  return `depth-${depth.toLowerCase()}`
}

function measureCards() {
  if (typeof document === 'undefined') return
  const cards = [...document.querySelectorAll<HTMLElement>('.bank .list .card')]
  const rows = safeVirtualItems.value
  cards.forEach((card, index) => {
    const row = rows[index]
    if (!row) return
    card.dataset.index = String(row.index)
    virtualizer.value.measureElement(card)
  })
}

function prevPage() {
  if (page.value > 1) page.value -= 1
}

function nextPage() {
  if (page.value < pageCount.value) page.value += 1
}

watch(pagedItems, () => {
  nextTick(() => {
    virtualizer.value.measure()
    measureCards()
  })
})

watch(page, () => {
  nextTick(() => {
    virtualizer.value.measure()
    measureCards()
  })
})

watch(ratings, () => {
  nextTick(() => {
    virtualizer.value.measure()
    measureCards()
  })
})

onMounted(() => {
  nextTick(() => {
    virtualizer.value.measure()
    measureCards()
  })
})
</script>

<template>
  <p v-if="ratingLoadError" role="alert">{{ ratingLoadError }}</p>
  <div v-if="loading" class="empty">正在加载题库…</div>
  <div v-else-if="items.length" ref="scroll" class="list">
    <div :style="{ height: `${totalSize}px`, position: 'relative' }">
      <button
        v-for="row in safeVirtualItems"
        :key="pagedItems[row.index].id"
        type="button"
        class="card"
        :class="{ active: active?.id === pagedItems[row.index].id }"
        :aria-current="active?.id === pagedItems[row.index].id ? 'true' : undefined"
        :style="{ transform: `translateY(${row.start}px)` }"
        @click="open(pagedItems[row.index], $event)"
      >
        <i class="index">{{ String((page - 1) * normalizedPageSize + row.index + 1).padStart(2, '0') }}</i>
        <span class="card-main">
          <strong>{{ pagedItems[row.index].question }}</strong>
          <span class="card-meta">
            <span
              v-if="ratings[pagedItems[row.index].id]"
              class="rating-dot"
              :class="`rating-${ratings[pagedItems[row.index].id]}`"
              role="img"
              :title="ratingLabels[ratings[pagedItems[row.index].id]]"
              :aria-label="ratingLabels[ratings[pagedItems[row.index].id]]"
            />
            <span
              class="depth"
              :class="depthClass(pagedItems[row.index].depth)"
              :title="`难度 ${pagedItems[row.index].depth}`"
            >{{ pagedItems[row.index].depth }}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="meta-text">{{ roleSummary(pagedItems[row.index].roles) }}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="meta-text">{{ pagedItems[row.index].companies.join('、') }}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="meta-text">{{ pagedItems[row.index].topic }}</span>
            <template v-if="pagedItems[row.index].tags.length">
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="meta-tag">#{{ pagedItems[row.index].tags[0] }}</span>
              <span v-if="pagedItems[row.index].tags[1]" class="meta-tag">#{{ pagedItems[row.index].tags[1] }}</span>
            </template>
          </span>
        </span>
        <span class="arrow" aria-hidden="true">→</span>
      </button>
    </div>
  </div>
  <div v-else class="empty">{{ message || '没有找到匹配题目，请调整关键词或筛选条件。' }}</div>
  <nav v-if="pageCount > 1" class="pagination" aria-label="题目分页">
    <button type="button" :disabled="page === 1" @click="prevPage">上一页</button>
    <span>第 {{ page }} / {{ pageCount }} 页</span>
    <button type="button" :disabled="page === pageCount" @click="nextPage">下一页</button>
  </nav>
</template>

<style scoped>
.list {
  border-top: 1px solid var(--qb-border);
  border-bottom: 1px solid var(--qb-border);
  background: transparent;
  overflow: clip;
  scrollbar-gutter: stable;
}

.card {
  position: absolute;
  left: 0;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 16px;
  align-items: start;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  min-height: 96px;
  margin: 0;
  padding: 16px 14px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--vp-c-text-1);
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: background-color 0.16s ease;
}

.card::after {
  content: '';
  position: absolute;
  right: 14px;
  bottom: 0;
  left: 14px;
  height: 1px;
  background: var(--qb-border);
  transition: opacity 0.16s ease;
}

.card:last-child::after {
  display: none;
}

.card:hover {
  background: color-mix(in srgb, var(--vp-c-text-1) 5%, transparent);
}

.card:hover::after,
.card.active::after {
  opacity: 0;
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
  padding-top: 2px;
  color: var(--vp-c-text-2);
  font: 600 0.78rem/1.5 var(--vp-font-family-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.card:hover .index,
.card.active .index {
  color: var(--qb-accent-strong);
}

.card-main {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.card strong {
  display: block;
  min-width: 0;
  color: var(--vp-c-text-1);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  min-width: 0;
  color: var(--vp-c-text-2);
  font-size: 0.78rem;
  line-height: 1.5;
}

.depth {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.02em;
}

.depth-1 {
  background: var(--vp-c-green-soft);
  color: var(--vp-c-green-1);
}

.depth-2 {
  background: var(--vp-c-yellow-soft);
  color: var(--vp-c-yellow-1);
}

.depth-3 {
  background: var(--vp-c-red-soft);
  color: var(--vp-c-red-1);
}

.rating-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.rating-dot.rating-mastered {
  background: var(--vp-c-green-1);
}

.rating-dot.rating-uncertain {
  background: var(--vp-c-yellow-1);
}

.rating-dot.rating-review {
  background: var(--vp-c-red-1);
}

.meta-sep {
  color: var(--vp-c-text-2);
  opacity: 0.55;
}

.meta-text {
  color: var(--vp-c-text-2);
  overflow-wrap: anywhere;
}

.meta-tag {
  color: var(--vp-c-text-2);
  opacity: 0.72;
  white-space: nowrap;
}

.arrow {
  color: var(--vp-c-text-3);
  opacity: 0.55;
  font-size: 0.9rem;
  line-height: 1.5;
  text-align: right;
  transition: transform 0.16s ease, color 0.16s ease, opacity 0.16s ease;
}

.card:hover .arrow {
  color: var(--vp-c-text-1);
  opacity: 1;
  transform: translateX(2px);
}

.card.active .arrow {
  color: var(--qb-accent-strong);
  opacity: 1;
}

.empty {
  padding: 36px 16px;
  color: var(--vp-c-text-2);
  font-size: 0.86rem;
  text-align: center;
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
    grid-template-columns: 24px minmax(0, 1fr) 14px;
    gap: 6px;
    min-height: 0;
    padding: 14px 10px;
  }

  .card::after {
    right: 10px;
    left: 10px;
  }

  .card strong {
    font-size: 0.9375rem;
  }

  .card-meta {
    font-size: 0.74rem;
  }

  .pagination {
    justify-content: space-between;
  }

  .pagination button {
    min-width: 74px;
    height: 34px;
  }
}
</style>
