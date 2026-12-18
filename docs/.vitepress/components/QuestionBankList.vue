<script setup lang="ts">
import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'
import { RATING_LABELS } from '../lib/question-bank-client'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankList must be used inside QuestionBank')

const { loading, items, message, pagedItems, page, pageCount, normalizedPageSize, ratings, open } = bank

const scroll = ref<HTMLElement | null>(null)
const virtualizer = useVirtualizer({
  count: () => pagedItems.value.length,
  getScrollElement: () => scroll.value,
  estimateSize: () => 132,
  overscan: 3
})
const virtualItems = computed(() => virtualizer.value.getVirtualItems())
const safeVirtualItems = computed(() => virtualItems.value.filter((row) => row && pagedItems.value[row.index]))
const totalSize = computed(() => virtualizer.value.getTotalSize())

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
  virtualizer.value.setOptions({ ...virtualizer.value.options, count: pagedItems.value.length })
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

onMounted(() => {
  nextTick(() => {
    virtualizer.value.measure()
    measureCards()
  })
})
</script>

<template>
  <div v-if="loading" class="empty">正在加载题库…</div>
  <div v-else-if="items.length" ref="scroll" class="list">
    <div :style="{ height: `${totalSize}px`, position: 'relative' }">
      <button
        v-for="row in safeVirtualItems"
        :key="pagedItems[row.index].id"
        class="card"
        :style="{ transform: `translateY(${row.start}px)` }"
        @click="open(pagedItems[row.index], $event)"
      >
        <i>{{ String((page - 1) * normalizedPageSize + row.index + 1).padStart(2, '0') }}</i>
        <strong>
          {{ pagedItems[row.index].question }}
          <small>
            <em>{{ pagedItems[row.index].companies.join('、') }}</em>
            <em>{{ pagedItems[row.index].topic }}</em>
            <em v-for="x in pagedItems[row.index].tags.slice(0, 2)" :key="x">{{ x }}</em>
            <em v-if="ratings[pagedItems[row.index].id]" class="rating">
              {{ RATING_LABELS[ratings[pagedItems[row.index].id]] }}
            </em>
          </small>
        </strong>
        <span aria-hidden="true">↗</span>
      </button>
    </div>
  </div>
  <div v-else class="empty">{{ message || '没有找到匹配题目，请调整关键词或筛选条件。' }}</div>
  <nav v-if="pageCount > 1" class="pagination" aria-label="题目分页">
    <button :disabled="page === 1" @click="prevPage">上一页</button>
    <span>第 {{ page }} / {{ pageCount }} 页</span>
    <button :disabled="page === pageCount" @click="nextPage">下一页</button>
  </nav>
</template>

<style scoped>
.list{height:auto;min-height:0;overflow:visible;border-top:1px solid var(--vp-c-divider);scrollbar-gutter:stable}.card{position:absolute;left:0;display:grid;grid-template-columns:38px 1fr 20px;gap:10px;width:100%;height:132px!important;min-height:132px;padding:21px 4px;text-align:left;border:0;border-bottom:1px solid var(--vp-c-divider);background:var(--vp-c-bg);cursor:pointer;color:var(--vp-c-text-1)}.card:hover{background:var(--vp-c-bg-soft)}.card>span{color:var(--vp-c-text-3);font-size:.78rem}.card i{color:#21a77d;font:.76rem var(--vp-font-family-mono)}.card strong{line-height:1.5;font-size:.98rem}.card small{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px;line-height:1.2}.card em{font-style:normal;font-size:.68rem;color:#168260}.card em:first-child{color:var(--vp-c-brand-1);font-weight:650}.card em+em{color:var(--vp-c-text-3)}.card em.rating{padding:2px 6px;border-radius:99px;background:color-mix(in srgb,var(--vp-c-brand-1) 12%,transparent);color:var(--vp-c-brand-1)}.empty{padding:64px 15px;text-align:center;color:var(--vp-c-text-2)}.pagination{display:flex;justify-content:center;align-items:center;gap:6px;padding:18px 0 4px}.pagination button{min-width:34px;height:34px;padding:0 10px;border:1px solid var(--vp-c-divider);border-radius:8px;background:transparent;color:var(--vp-c-text-2);cursor:pointer;font:inherit;font-size:.78rem}.pagination button.on{border-color:var(--vp-c-brand-1);background:color-mix(in srgb,var(--vp-c-brand-1) 15%,transparent);color:var(--vp-c-brand-1);font-weight:700}.pagination button:disabled{cursor:not-allowed;opacity:.4}.pagination>span{padding:0 8px;color:var(--vp-c-text-2);font-size:.8rem}
@media(max-width:640px){.card{height:148px!important;min-height:148px}.pagination{justify-content:space-between;padding-bottom:8px}.pagination button{min-width:88px;padding:0 8px}}
</style>
