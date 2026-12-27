import { computed, ref, watch, type Ref } from 'vue'
import {
  matchesQuestionFilters,
  type QuestionBankIndex,
  type QuestionIndexItem,
  type QuestionRole
} from '../lib/question-bank-client.ts'

// VitePress 在 popstate 时会从 lean 页面模块切换到完整页面模块并重建页面组件，
// 展开状态属于同一会话内的浏览习惯，写入 sessionStorage 避免随重建丢失。
const EXPANDED_STORAGE_KEY = 'question-bank-expanded'

function readExpandedState(): { tags: boolean; topics: boolean } {
  if (typeof window === 'undefined') return { tags: false, topics: false }
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(EXPANDED_STORAGE_KEY) || 'null') as unknown
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { tags: false, topics: false }
    const value = saved as Record<string, unknown>
    return { tags: value.tags === true, topics: value.topics === true }
  } catch {
    return { tags: false, topics: false }
  }
}

function saveExpandedState(tags: boolean, topics: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify({ tags, topics }))
  } catch {
    // 隐私模式或存储已满时忽略，展开状态仅影响当前页面实例。
  }
}

interface FacetSelection {
  roles: Ref<QuestionRole[]>
  company: Ref<string | null>
  topic: Ref<string | null>
  tag: Ref<string | null>
  tagSlug: Ref<string | null>
}

export function useQuestionFacets(
  questions: Readonly<Ref<QuestionIndexItem[]>>,
  stats: Readonly<Ref<QuestionBankIndex['stats'] | null>>,
  selection: FacetSelection
) {
  const { roles, company, topic, tag, tagSlug } = selection
  const expandedState = readExpandedState()
  const tagsExpanded = ref(expandedState.tags)
  const topicsExpanded = ref(expandedState.topics)

  const companies = computed(() => stats.value?.companies.map((entry) => entry.name)
    || [...new Set(questions.value.flatMap((question) => question.companies))])
  const topics = computed(() => stats.value?.topics.map((entry) => entry.name)
    || [...new Set(questions.value.flatMap((question) => question.topic))])
  const baseVisibleTopics = computed(() => topicsExpanded.value ? topics.value : topics.value.slice(0, 4))
  const visibleTopics = computed(() => {
    const base = baseVisibleTopics.value
    if (topic.value && !base.includes(topic.value)) return [...base, topic.value]
    return base
  })
  const remainingTopicCount = computed(() => Math.max(
    0,
    topics.value.length - (topic.value && !topics.value.slice(0, 4).includes(topic.value) ? 5 : 4)
  ))

  const tagFrequency = (source: QuestionIndexItem[]) => {
    const counts = new Map<string, number>()
    source.forEach((question) => question.tags.forEach((value) => {
      counts.set(value, (counts.get(value) || 0) + 1)
    }))
    return counts
  }
  const sortTags = (counts: Map<string, number>) => [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([value]) => value)
  const allTags = computed(() => sortTags(tagFrequency(questions.value)))
  // 技术标签只随岗位、公司和专题联动，关键词等其他筛选不收窄可选范围。
  const upstreamQuestions = computed(() => {
    const filters = { roles: roles.value, company: company.value, topic: topic.value }
    return questions.value.filter(question => matchesQuestionFilters(question, filters))
  })
  const upstreamCounts = computed(() => tagFrequency(upstreamQuestions.value))
  const availableTagCounts = computed(() => {
    const counts = upstreamCounts.value
    if (!tag.value || counts.has(tag.value)) return counts
    return new Map(counts).set(tag.value, 0)
  })
  const availableTags = computed(() => sortTags(availableTagCounts.value))
  const availableTagSet = computed(() => new Set(upstreamCounts.value.keys()))
  const activeTagLabel = computed(() => tag.value || (
    tagSlug.value ? resolveTagLabel(tagSlug.value) || tagSlug.value : null
  ))
  const collapsedTags = computed(() => {
    const base = availableTags.value.slice(0, 6)
    const selected = activeTagLabel.value
    if (selected && availableTagCounts.value.has(selected) && !base.includes(selected)) base.push(selected)
    return base
  })
  const visibleTags = computed(() => tagsExpanded.value ? availableTags.value : collapsedTags.value)
  const remainingTagCount = computed(() => availableTags.value.length - collapsedTags.value.length)
  const totalTags = computed(() => allTags.value.length)

  function resolveTagLabel(slug: string): string | null {
    const fromStats = stats.value?.tags.find((entry) => entry.slug === slug)?.label
    if (fromStats) return fromStats
    const question = questions.value.find((item) => item.tagSlugs.includes(slug))
    if (!question) return null
    const index = question.tagSlugs.indexOf(slug)
    return question.tags[index] || slug
  }

  function pruneTags() {
    if (!questions.value.length) return
    if (tag.value && !availableTagSet.value.has(tag.value)) tag.value = null
    const slug = tagSlug.value
    if (slug && !upstreamQuestions.value.some(question => question.tagSlugs.includes(slug))) tagSlug.value = null
  }

  watch([roles, company, topic, questions], pruneTags)

  watch([tagsExpanded, topicsExpanded], ([tags, topics]) => {
    saveExpandedState(tags, topics)
  })

  return {
    companies, topics, tagsExpanded, topicsExpanded, baseVisibleTopics, visibleTopics, remainingTopicCount,
    allTags, availableTagCounts, availableTags, availableTagSet, visibleTags, remainingTagCount, totalTags,
    activeTagLabel, resolveTagLabel, pruneTags
  }
}
