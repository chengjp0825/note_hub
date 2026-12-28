<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { QUESTION_ROLE_LABELS } from '../lib/question-bank-client'
import { QUESTION_BANK_KEY } from '../composables/useQuestionBank'

const bank = inject(QUESTION_BANK_KEY)
if (!bank) throw new Error('QuestionBankFilters must be used inside QuestionBank')

const {
  loading,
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
  reviewedCount,
  remainingItems,
  startRemaining,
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
const searchInput = ref<HTMLInputElement | null>(null)
const randomButton = ref<HTMLButtonElement | null>(null)
const canReview = computed(() => !ratingLoadError.value && reviewItems.value.length > 0)
const canResume = computed(() => !ratingLoadError.value && remainingItems.value.length > 0)
const primaryAction = computed(() => canResume.value ? 'resume' : canReview.value ? 'review' : 'random')
const reviewScope = '包含所有结果页，先复习「需要复习」，再复习「还模糊」。'

const panelButton = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const panelExpanded = ref(false)
let narrow: MediaQueryList
const preferenceKey = () => narrow.matches ? 'question-bank-filters-mobile' : 'question-bank-filters-desktop'
const isFilterAnchor = () => ['#filters-topic', '#filters-company', '#filters-tag'].includes(location.hash)

// 总开关独立于专题、标签各自的“更多”，横竖屏切换时不覆盖另一种布局的偏好。
function restorePanel() {
  let saved = null
  try {
    saved = sessionStorage.getItem(preferenceKey())
  } catch {
    // 存储不可用时仍允许本页手动切换。
  }
  panelExpanded.value = saved === null ? !narrow.matches : saved === 'open'
  if (!panelExpanded.value && panel.value?.contains(document.activeElement)) {
    panelButton.value?.focus({ preventScroll: true })
  }
}

function togglePanel() {
  panelExpanded.value = !panelExpanded.value
  // 锚点跳转会自动打开筛选。手动收起后，抽屉后退重建组件时要尊重本条历史记录。
  if (isFilterAnchor()) {
    history.replaceState({ ...history.state, questionBankFiltersClosed: !panelExpanded.value }, '')
  }
  try {
    sessionStorage.setItem(preferenceKey(), panelExpanded.value ? 'open' : 'closed')
  } catch {
    // 无法持久化时保留当前组件状态。
  }
}

// 从公司页或侧栏进来时目标必须可见，但不应覆盖手动保存的展开偏好。
function revealAnchor() {
  if (!isFilterAnchor() || history.state?.questionBankFiltersClosed) return
  panelExpanded.value = true
  if (loading.value || history.state?.scrollPosition != null) return
  // 路由可能在筛选展开、选项渲染之前就已滚动。等本轮布局完成后只补齐视口外的目标。
  const hash = location.hash
  nextTick(() => requestAnimationFrame(() => {
    if (!panelExpanded.value || hash !== location.hash || history.state?.questionBankDrawer) return
    const group = panel.value?.querySelector(hash)
    const target = group?.querySelector('[aria-pressed="true"]') ?? group
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }))
}

watch(loading, revealAnchor)

onMounted(() => {
  narrow = window.matchMedia('(max-width: 640px)')
  restorePanel()
  revealAnchor()
  narrow.addEventListener('change', restorePanel)
  window.addEventListener('hashchange', revealAnchor)
  window.addEventListener('question-bank-route-change', revealAnchor)
})

onUnmounted(() => {
  narrow.removeEventListener('change', restorePanel)
  window.removeEventListener('hashchange', revealAnchor)
  window.removeEventListener('question-bank-route-change', revealAnchor)
})

const removableFilters = computed(() => {
  const filters: { label: string, value: string, remove: () => void }[] = []
  if (!panelExpanded.value) {
    if (topic.value) filters.push({ label: '专题', value: topic.value, remove: selectAllTopic })
    if (company.value) filters.push({ label: '公司', value: company.value, remove: selectAllCompany })
    if (activeTagLabel.value) filters.push({ label: '技术标签', value: activeTagLabel.value, remove: selectAllTag })
  }
  if (clusterLabel.value) filters.push({ label: '题组', value: clusterLabel.value, remove: () => { cluster.value = null } })
  if (moduleLabels.value.length) filters.push({
    label: '模块', value: moduleLabels.value.join('、'), remove: () => { hardwareModules.value = [] }
  })
  return filters
})

function removeFilter(remove: () => void) {
  remove()
  panelButton.value?.focus({ preventScroll: true })
}

// 关闭抽屉后，排队中的写入或其他标签页仍可能移除当前聚焦的入口。
watch([canReview, canResume], ([review, resume]) => {
  const id = document.activeElement?.id
  if ((!review && id === 'qb-review') || (!resume && id === 'qb-resume')) {
    randomButton.value?.focus({ preventScroll: true })
  }
})

// 展开状态来自浏览器会话，折叠样式随索引加载后的选项生成，避免水合时沿用服务端的收起状态。
// 窄屏收起时优先展示选中的条件，其次展示当前可选的一项。
const topicPreview = computed(() => topic.value
  ?? visibleTopics.value.find(name => choiceCounts.value.topics.has(name)) ?? visibleTopics.value[0])
const tagPreview = computed(() => activeTagLabel.value
  ?? visibleTags.value.find(name => choiceCounts.value.tags.has(name)) ?? visibleTags.value[0])

function clearQuery(event: MouseEvent | KeyboardEvent) {
  if ('isComposing' in event && event.isComposing) return
  query.value = ''
  searchInput.value?.focus()
}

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
  <div class="tools">
    <header>
      <h1>岗位题库</h1>
      <div class="search" role="search" aria-label="题库搜索">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="7.5" />
          <path d="m16 16 5 5" />
        </svg>
        <input
          ref="searchInput"
          :value="query"
          aria-label="搜索题目、公司、岗位或技术标签"
          placeholder="搜索题目、公司或标签"
          @input="onQueryInput"
          @keydown.esc="clearQuery"
        >
        <button v-if="query" type="button" aria-label="清除关键词" @click="clearQuery">×</button>
      </div>
    </header>
    <div id="filters-role" class="filter-group" role="group" aria-label="岗位筛选，多个岗位满足任意一个即可">
      <b>岗位</b>
      <div>
        <button type="button" :aria-pressed="allRolesSelected()" :class="{ on: allRolesSelected() }" @click="selectAllRoles">全部</button>
        <button
          v-for="(name, key) in labels"
          :key="key"
          type="button"
          :aria-label="name"
          :aria-pressed="roles.includes(key)"
          :class="{ on: roles.includes(key) }"
          @click="toggle(key)"
        >
          <span class="role-name">{{ name }}</span>
          <span class="role-short" aria-hidden="true">{{ name.replace('嵌入式 ', '').replace('工程师', '').trim() }}</span>
        </button>
        <span v-if="roles.length > 1" class="filter-help">满足任一岗位</span>
        <span v-else class="filter-help optional">可多选</span>
      </div>
    </div>
    <div class="filter-controls">
      <button
        ref="panelButton"
        class="filter-toggle"
        type="button"
        aria-controls="qb-facets"
        :aria-expanded="panelExpanded"
        @click="togglePanel"
      >{{ panelExpanded ? '收起筛选' : '更多筛选' }}</button>
      <span v-if="!panelExpanded" class="filter-hint">专题 · 公司 · 标签</span>
      <button v-if="hasActiveFilters" type="button" class="clear" @click="removeFilter(clear)">清除筛选</button>
    </div>
    <div
      v-show="panelExpanded"
      id="qb-facets"
      ref="panel"
      @keydown.esc.stop="togglePanel(); panelButton?.focus()"
    >
      <div id="filters-topic" class="filter-group" role="group" aria-label="专题筛选">
        <b>专题</b>
        <div>
          <button type="button" :aria-pressed="!topic" :class="{ on: !topic }" @click="selectAllTopic">全部</button>
          <button
            v-for="name in visibleTopics"
            :key="name"
            type="button"
            :aria-pressed="topic === name"
            :disabled="topic !== name && (searching || !choiceCounts.topics.has(name))"
            :class="{ on: topic === name, 'extra-option': !topicsExpanded && name !== topicPreview }"
            @click="toggleTopic(name)"
          >{{ name }} <small>{{ choiceCounts.topics.get(name) ?? 0 }}</small></button>
          <button
            v-if="visibleTopics.length > 1"
            class="tag-more"
            :class="{ 'mobile-more': !remainingTopicCount }"
            :aria-label="topicsExpanded ? '收起专题' : '展开更多专题'"
            type="button"
            :aria-expanded="topicsExpanded"
            @click="toggleTopicsExpanded"
          >
            {{ topicsExpanded ? '收起' : '更多' }}<span v-if="!topicsExpanded" class="more-count">{{ remainingTopicCount }}</span>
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
        <div>
          <button type="button" :aria-pressed="!activeTagLabel" :class="{ on: !activeTagLabel }" @click="selectAllTag">全部</button>
          <button
            v-for="name in visibleTags"
            :key="name"
            type="button"
            :aria-pressed="activeTagLabel === name"
            :disabled="activeTagLabel !== name && (searching || !choiceCounts.tags.has(name))"
            :class="{ on: activeTagLabel === name, 'extra-option': !tagsExpanded && name !== tagPreview }"
            @click="toggleTag(name)"
          >{{ name }} <small>{{ choiceCounts.tags.get(name) ?? 0 }}</small></button>
          <button
            v-if="visibleTags.length > 1"
            class="tag-more"
            :class="{ 'mobile-more': !remainingTagCount }"
            :aria-label="tagsExpanded ? '收起技术标签' : '展开更多技术标签'"
            type="button"
            :aria-expanded="tagsExpanded"
            @click="toggleTagsExpanded"
          >
            {{ tagsExpanded ? '收起' : '更多' }}<span v-if="!tagsExpanded" class="more-count">{{ remainingTagCount }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
  <div v-if="removableFilters.length" class="scope">
    <button
      v-for="filter in removableFilters"
      :key="filter.label"
      type="button"
      :aria-label="'清除' + filter.label + ' ' + filter.value"
      @click="removeFilter(filter.remove)"
    >{{ filter.label }} · {{ filter.value }} ×</button>
  </div>
  <div class="count" aria-live="polite" :aria-busy="searching">
    <div class="count-info">
      <b>共 {{ items.length }} 题 · 第 {{ page }} / {{ pageCount }} 页</b>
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
    </div>
    <div v-if="items.length" class="count-actions">
      <button
        v-if="canResume"
        id="qb-resume"
        type="button"
        class="resume"
        :class="{ 'is-primary': primaryAction === 'resume' }"
        :disabled="searching"
        :aria-label="(reviewedCount ? '继续练习' : '顺序练习') + '，按当前顺序练习所有分页中未练的 ' + remainingItems.length + ' 题'"
        @click="startRemaining(remainingItems, $event)"
      >
        {{ reviewedCount ? '继续练习' : '顺序练习' }}
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
      </button>
      <button
        v-if="canReview"
        id="qb-review"
        type="button"
        class="review"
        :class="{ 'is-primary': primaryAction === 'review' }"
        :disabled="searching"
        :title="reviewScope"
        :aria-description="reviewScope"
        @click="startReview(reviewItems, $event)"
      >复习薄弱题 {{ reviewItems.length }}</button>
      <button
        id="qb-random"
        ref="randomButton"
        type="button"
        class="random"
        :class="{ 'is-primary': primaryAction === 'random' }"
        :disabled="searching"
        @click="openRandom"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h2c5 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3.4-1.6 5-4m4-5c1.4-2 2.4-3 4-3h3m-3-3 3 3-3 3" />
        </svg>
        随机练习
      </button>
    </div>
    <div
      v-if="items.length && !ratingLoadError"
      class="scope-progress"
      :class="{ complete: !remainingItems.length }"
    >
      <span class="scope-total">{{ hasActiveFilters ? '本组' : '全库' }}已练 {{ reviewedCount }} / {{ items.length }}</span>
      <span class="track" aria-hidden="true">
        <span :style="{ width: (reviewedCount / items.length) * 100 + '%' }" />
      </span>
      <span v-if="!remainingItems.length">已全部练习</span>
    </div>
  </div>
</template>

<style scoped>
.tools {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  min-width: 0;
  padding-bottom: 18px;
}

.tools header {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.tools h1 {
  margin: 0;
  font-size: 1.62rem;
  line-height: 1.4;
  letter-spacing: 0;
}

.search {
  display: flex;
  align-items: center;
  gap: 9px;
  width: min(56%, 380px);
  padding: 0 12px;
  border: 1px solid var(--qb-border);
  border-radius: 9px;
  background: var(--qb-surface-2);
  color: var(--vp-c-text-2);
}

.tools svg,
.count svg {
  width: 16px;
  height: 16px;
  flex: none;
}

.search input {
  width: 100%;
  min-width: 0;
  height: 38px;
  font: inherit;
  font-size: 0.875rem;
  color: var(--vp-c-text-1);
  outline: none;
}

.search input::placeholder {
  color: var(--vp-c-text-2);
}

.search:focus-within,
.page-size input:focus {
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 0 0 3px var(--qb-accent-soft);
  background: var(--qb-surface);
}

.search button {
  flex: none;
  width: 32px;
  height: 32px;
  margin-right: -8px;
  font-size: 1.25rem;
  color: var(--vp-c-text-2);
}

#qb-facets {
  grid-column: 1 / -1;
  display: grid;
  gap: inherit;
  min-width: 0;
}

.filter-controls {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  justify-content: flex-end;
}

.filter-hint {
  display: none;
}

.filter-group {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 8px;
  scroll-margin-top: calc(var(--vp-nav-height) + 16px);
}

.filter-group > b {
  color: var(--vp-c-text-2);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 32px;
}

.filter-group > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.filter-group button,
.filter-controls button,
.count button,
.scope button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 4px 9px;
  border-radius: 7px;
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 0.84375rem;
  line-height: 1.5;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.filter-group button:disabled,
.count button:disabled {
  color: var(--vp-c-text-3);
  cursor: not-allowed;
}

.filter-group button:not(:disabled, .on):hover,
.filter-controls button:hover {
  background: var(--qb-surface-2);
  color: var(--qb-accent-strong);
}

.tools button:focus-visible,
.count button:focus-visible,
.scope button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.filter-group button.on {
  background: var(--qb-accent-soft);
  color: var(--qb-accent-strong);
  font-weight: 600;
}

.filter-group button small,
.filter-help {
  color: var(--vp-c-text-2);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.filter-group .on small,
.filter-group button:disabled small {
  color: inherit;
}

.filter-help {
  padding-inline-start: 4px;
}

.filter-group .tag-more,
.filter-controls .filter-toggle {
  color: var(--qb-accent-strong);
}

.filter-controls button {
  padding-inline: 6px;
  color: var(--vp-c-text-2);
  font-size: 0.8125rem;
}

.tag-more::after,
.filter-toggle::after {
  content: '';
  width: 6px;
  height: 6px;
  margin: 0 2px 3px 3px;
  border: solid currentColor;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}

.tag-more[aria-expanded="true"]::after,
.filter-toggle[aria-expanded="true"]::after {
  margin-block: 3px 0;
  transform: rotate(225deg);
}

.role-short,
.filter-group .mobile-more {
  display: none;
}

/* 双侧栏会压缩题库正文，按岗位行的实际宽度决定是否用短名称。 */
#filters-role {
  container-type: inline-size;
}

@container (max-width: 530px) {
  .role-name {
    display: none;
  }

  .role-short {
    display: inline;
  }
}

.count,
.count-info,
.count-actions,
.scope {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.scope {
  padding-bottom: 12px;
}

.count {
  justify-content: space-between;
  padding: 12px 0 10px;
  border-top: 1px solid var(--qb-border);
}

.count-info {
  gap: 16px;
}

.count b {
  color: var(--vp-c-text-2);
  font-size: 0.84rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.count button {
  padding-inline: 12px;
  font-size: 0.8125rem;
  font-weight: 550;
  border-radius: 8px;
  white-space: nowrap;
}

.scope button,
.count .review {
  border: 1px solid var(--qb-border);
  color: var(--qb-accent-strong);
  overflow-wrap: anywhere;
}

.scope button:hover,
.count .review:hover {
  background: var(--qb-accent-tint);
}

.count .random {
  gap: 5px;
  padding-inline: 6px;
  color: var(--vp-c-text-2);
}

.count .random:hover {
  background: var(--qb-surface-2);
  color: var(--qb-accent-strong);
}

.count button.is-primary {
  padding-inline: 12px;
  border-color: transparent;
  background: var(--qb-primary);
  color: var(--vp-c-white);
}

.count button.is-primary:not(:disabled):hover {
  background: var(--qb-primary-hover);
}

.count button:disabled {
  opacity: 0.6;
}

.scope-progress {
  flex-basis: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 20px;
  color: var(--vp-c-text-2);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.scope-progress .track {
  flex: 1;
  height: 5px;
  overflow: hidden;
  background: var(--qb-border);
  border-radius: 4px;
}

.scope-progress .track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--vp-c-brand-1);
}

.scope-progress.complete {
  color: var(--vp-c-green-1);
}

.scope-progress.complete .track span {
  background: currentColor;
}

.page-size {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--vp-c-text-2);
  font-size: 0.8125rem;
  white-space: nowrap;
}

.page-size input {
  width: 48px;
  height: 30px;
  border: 1px solid var(--qb-border);
  border-radius: 7px;
  background: var(--qb-surface);
  color: var(--vp-c-text-1);
  font: inherit;
  text-align: center;
  font-variant-numeric: tabular-nums;
  outline: 0;
}

/* 宽屏已有常驻右栏的清除按钮。 */
@media (min-width: 1101px) {
  .filter-controls .clear {
    display: none;
  }
}

@media (min-width: 641px) and (max-width: 1400px) {
  .filter-group {
    grid-template-columns: 56px minmax(0, 1fr);
    gap: 4px;
  }

  .filter-group > div {
    column-gap: 2px;
  }

  .filter-group button {
    padding-inline: 5px;
    gap: 3px;
  }
}

@media (max-width: 640px) {
  .tools {
    grid-template-columns: minmax(0, 1fr);
    gap: 5px;
    padding-bottom: 8px;
  }

  .tools header {
    gap: 10px;
    margin-bottom: 4px;
  }

  .tools h1 {
    flex: none;
    font-size: 1.38rem;
  }

  .search {
    flex: 1;
    min-width: 0;
  }

  .search input {
    font-size: 1rem;
  }

  .search input::placeholder {
    font-size: 0.875rem;
  }

  .filter-group {
    grid-template-columns: 54px minmax(0, 1fr);
    gap: 4px;
  }

  .filter-group > div {
    gap: 3px;
  }

  .filter-group button,
  .filter-controls button {
    padding: 4px 7px;
    font-size: 0.8125rem;
    min-height: 34px;
  }

  .filter-controls {
    align-items: center;
    justify-content: flex-start;
    gap: 4px;
  }

  .filter-controls .filter-toggle {
    margin-left: -7px;
  }

  .filter-hint {
    display: inline;
    color: var(--vp-c-text-2);
    font-size: 0.75rem;
  }

  .filter-controls .clear {
    margin-left: auto;
  }

  #filters-company > div {
    column-gap: 2px;
  }

  #filters-company button {
    padding-inline: 4px;
  }

  .role-name,
  .filter-help.optional,
  #filters-company small,
  .more-count {
    display: none;
  }

  .role-short {
    display: inline;
  }

  .filter-group .extra-option {
    display: none;
  }

  .filter-group .tag-more {
    margin-left: auto;
    display: inline-flex;
  }

  .count {
    padding: 8px 0;
    row-gap: 8px;
  }

  .count-info,
  .count-actions {
    flex-grow: 1;
    gap: 6px;
  }

  .count-info {
    justify-content: space-between;
  }

  .count button,
  .count button.is-primary {
    padding-inline: 9px;
    min-height: 36px;
  }

  .count .random {
    gap: 4px;
  }

  .count .random:not(.is-primary) {
    margin-left: auto;
    padding-inline: 6px;
  }
}

@media (max-width: 374px) {
  .filter-group button {
    padding-inline: 4px;
  }

  #filters-company button {
    padding-inline: 2px;
  }

  .count button,
  .count button.is-primary {
    padding-inline: 6px;
  }
}

@media (max-width: 359px) {
  .search {
    gap: 5px;
    padding-inline: 8px;
  }

  .filter-controls {
    flex-wrap: wrap;
  }

  .count-actions {
    flex-basis: 100%;
  }
}
</style>
