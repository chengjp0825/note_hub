export const ORIGIN_LABELS = {
  interview: '面经题',
  foundation: '岗位基础题',
  scenario: '工程场景题'
}

// 旧数据未写 origin，始终走面经校验。不能根据来源缺失推断成编写题。
export function questionOriginError({ id, origin = 'interview', basis, companies, sources }) {
  if (typeof origin !== 'string' || !Object.hasOwn(ORIGIN_LABELS, origin)) {
    return 'origin must be interview, foundation or scenario'
  }
  if (!Array.isArray(companies) || !Array.isArray(sources)) return 'companies and sources must be arrays'
  if (origin !== 'interview') {
    if (companies.length) return `${origin} questions must have empty companies`
    if (sources.length) return `${origin} questions cannot have raw sources`
    if (typeof basis !== 'string' || !basis.trim()) return `${origin} questions must have a non-empty basis`
    return null
  }
  if (basis !== undefined) return 'interview questions cannot replace raw evidence with basis'
  if (!sources.length) return 'must have at least one matching raw question source'
  const names = new Set()
  for (const source of sources) {
    if (!['GENERAL', 'GENERALIZABLE'].includes(source?.classification) ||
        !Array.isArray(source.questionBankIds) || !source.questionBankIds.includes(id) ||
        typeof source.company !== 'string' || !source.company.trim() ||
        typeof source.rawQuestion !== 'string' || !source.rawQuestion.trim()) {
      return 'invalid raw question source'
    }
    names.add(source.company)
  }
  if (companies.length !== names.size || new Set(companies).size !== names.size ||
      !companies.every(name => names.has(name))) {
    return 'companies must match raw source companies'
  }
  return null
}
