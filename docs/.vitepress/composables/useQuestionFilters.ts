import { computed, ref, type Ref } from 'vue'
import { filterQuestions, QUESTION_ROLE_KEYS, type QuestionBankIndex, type QuestionIndexItem, type QuestionRole } from '../lib/question-bank-client.ts'
import { hasQuestionFilters, type QuestionBankFilters } from '../lib/question-bank-query.ts'
import { useQuestionFacets } from './useQuestionFacets.ts'

// 深链参数沿用题库的稳定标识。界面只翻译已知名称，未知值仍能辨认和清除。
const scopeLabels = new Map([
  ['dcdc-selection-efficiency', 'DC-DC 选型与效率'], ['ldo-conversion-choice', 'LDO 与电源转换选型'],
  ['power-rail-validation', '电源轨验证'], ['power-dynamics-debug', '电源动态调试'],
  ['pcb-stackup-tradeoff', 'PCB 叠层取舍'], ['ddr-bringup', 'DDR 调试'],
  ['mipi-link', 'MIPI 链路'], ['clock-timing', '时钟与时序'],
  ['high-speed-interface', '高速接口'], ['ethernet-debug', '以太网调试'],
  ['usb-stability', 'USB 稳定性'], ['freertos-mechanism', 'FreeRTOS 机制'],
  ['rs485-modbus', 'RS-485 与 Modbus'], ['spi-protocol', 'SPI 协议'],
  ['analog-input-conditioning', '模拟输入调理'], ['actuator-design', '执行器设计'],
  ['temperature-control', '温度控制'], ['board-bringup-debug', '板级调试'],
  ['power-conversion', '电源转换'], ['pcb-si-pi', 'PCB 信号与电源完整性'],
  ['ddr', 'DDR'], ['mipi', 'MIPI'], ['high-speed-serial', '高速串行接口'],
  ['ethernet', '以太网'], ['clock', '时钟'], ['fpga-platform', 'FPGA 平台'],
  ['mcu-periph', 'MCU 外设'], ['board-bus', '板级总线'], ['industrial-serial', '工业串行接口'],
  ['analog-acquisition', '模拟采集'], ['control-actuator', '控制与执行器'], ['storage', '存储']
])
const scopeLabel = (slug: string) => scopeLabels.get(slug) ?? slug

export function useQuestionFilters(
  questions: Readonly<Ref<QuestionIndexItem[]>>,
  stats: Readonly<Ref<QuestionBankIndex['stats'] | null>>
) {
  const query = ref('')
  const roles = ref<QuestionRole[]>([])
  const company = ref<string | null>(null)
  const topic = ref<string | null>(null)
  const tag = ref<string | null>(null)
  const tagSlug = ref<string | null>(null)
  const cluster = ref<string | null>(null)
  const hardwareModules = ref<string[]>([])
  const clusterLabel = computed(() => cluster.value && scopeLabel(cluster.value))
  const moduleLabels = computed(() => hardwareModules.value.map(scopeLabel))
  const { resolveTagLabel, pruneTags, ...facets } = useQuestionFacets(questions, stats, {
    roles, company, topic, tag, tagSlug
  })

  const activeFilterRoles = computed(() => roles.value)
  const activeFilterQuery = computed(() => query.value.trim())
  const hasActiveFilters = computed(() => hasQuestionFilters(currentFilters()))

  function currentFilters(): QuestionBankFilters {
    return {
      roles: [...roles.value],
      company: company.value,
      topic: topic.value,
      tag: tag.value,
      tagSlug: tagSlug.value,
      query: query.value.trim() || null,
      cluster: cluster.value,
      hardwareModules: [...hardwareModules.value]
    }
  }

  function toggle(role: QuestionRole) {
    const next = roles.value.includes(role)
      ? roles.value.filter((value) => value !== role)
      : [...roles.value, role]
    roles.value = next.length === QUESTION_ROLE_KEYS.length ? [] : next
  }
  function selectAllRoles() { roles.value = [] }
  function toggleCompany(name: string) { company.value = company.value === name ? null : name }
  function selectAllCompany() { company.value = null }
  function toggleTopic(name: string) { topic.value = topic.value === name ? null : name }
  function selectAllTopic() { topic.value = null }
  function toggleTag(name: string) {
    tag.value = tag.value === name ? null : name
    tagSlug.value = null
  }
  function selectAllTag() {
    tag.value = null
    tagSlug.value = null
  }

  function normalizeRoles(values: string[]): QuestionRole[] {
    const next = [...new Set(values.filter((value): value is QuestionRole =>
      QUESTION_ROLE_KEYS.includes(value as QuestionRole)
    ))]
    return next.length === QUESTION_ROLE_KEYS.length ? [] : next
  }

  function restoreFilters(parsed: QuestionBankFilters) {
    roles.value = normalizeRoles(parsed.roles || [])
    company.value = parsed.company || null
    topic.value = parsed.topic || null
    tagSlug.value = parsed.tagSlug || null
    const label = tagSlug.value ? resolveTagLabel(tagSlug.value) : null
    tag.value = label || parsed.tag || null
    query.value = parsed.query || ''
    cluster.value = parsed.cluster || null
    hardwareModules.value = [...(parsed.hardwareModules || [])]
    // 在恢复结果和页码前移除不属于当前岗位、公司或专题的标签。
    pruneTags()
  }

  function clear() {
    restoreFilters({})
  }

  // 仅在空结果时求值。给出保留其他条件且确实能找到题目的操作。
  const recoveryOptions = computed(() => {
    const filters = currentFilters()
    const choices: { label: string, count: number, clear: () => void }[] = []
    function offer(label: string, next: QuestionBankFilters) {
      const count = filterQuestions(questions.value, next).length
      if (count) choices.push({ label, count, clear: () => restoreFilters(next) })
    }
    if (filters.query) offer('关键词', { ...filters, query: null })
    if (filters.topic) offer('专题', { ...filters, topic: null })
    if (filters.company) offer('公司', { ...filters, company: null })
    if (filters.tag || filters.tagSlug) offer('标签', { ...filters, tag: null, tagSlug: null })
    if (filters.cluster) offer('题组', { ...filters, cluster: null })
    if (filters.hardwareModules?.length) offer('模块', { ...filters, hardwareModules: [] })
    if (filters.roles?.length) {
      offer('岗位', { ...filters, roles: [] })
      if (!choices.length) offer('其他条件', { roles: filters.roles })
    }
    return choices
  })

  return {
    query, roles, company, topic, tag, tagSlug, cluster, hardwareModules, ...facets,
    clusterLabel, moduleLabels, activeFilterRoles, activeFilterQuery, hasActiveFilters, currentFilters, restoreFilters,
    toggle, selectAllRoles, toggleCompany, selectAllCompany, toggleTopic, selectAllTopic,
    toggleTag, selectAllTag, clear, recoveryOptions
  }
}
