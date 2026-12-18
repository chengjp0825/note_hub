import MiniSearch from 'minisearch'
import {
  matchesQuestion,
  type QuestionBankFilters
} from '../lib/question-bank-client'

interface QuestionIndex {
  id: string
  question: string
  roles: string[]
  companies: string[]
  topic: string
  tags: string[]
  tagSlugs: string[]
  hardware_modules: string[]
  cluster: string | null
}

type SearchDocument = QuestionIndex & {
  rolesText: string
  companiesText: string
  tagsText: string
  modulesText: string
}

let questions: QuestionIndex[] = []
let roleLabels: Record<string, string> = {}
let search: MiniSearch<SearchDocument> | undefined

const normalize = (value: string) => value.trim().toLocaleLowerCase()

self.onmessage = (event: MessageEvent) => {
  if (event.data.type === 'init') {
    questions = event.data.questions as QuestionIndex[]
    roleLabels = (event.data.roleLabels || {}) as Record<string, string>
    search = new MiniSearch<SearchDocument>({
      fields: ['question', 'rolesText', 'companiesText', 'topic', 'tagsText', 'modulesText'],
      storeFields: ['id'],
      searchOptions: { prefix: true, fuzzy: 0.15 }
    })
    search.addAll(questions.map((item) => ({
      ...item,
      rolesText: item.roles.flatMap((role) => roleLabels[role] ? [role, roleLabels[role]] : [role]).join(' '),
      companiesText: item.companies.join(' '),
      tagsText: [...item.tags, ...item.tagSlugs].join(' '),
      modulesText: item.hardware_modules.join(' ')
    })))
    self.postMessage({ type: 'ready' })
    return
  }

  if (event.data.type === 'search' && search) {
    const query = normalize(event.data.query || '')
    const roles: string[] = event.data.roles || []
    const company: string | null = event.data.company || null
    const topic: string | null = event.data.topic || null
    const tag: string | null = event.data.tag || null
    const tagSlug: string | null = event.data.tagSlug || null
    const cluster: string | null = event.data.cluster || null
    const hardwareModules: string[] = event.data.hardwareModules || []
    const matches = query ? search.search(query, { prefix: true, fuzzy: 0.15 }) : []
    const rank = new Map(matches.map((result, index) => [result.id, index]))
    const filters: QuestionBankFilters = {
      roles, company, topic, tag, tagSlug, cluster, hardwareModules, query: query || null
    }
    const results = questions
      .filter((item) => matchesQuestion(item, filters))
      .sort((a, b) => {
        const aRank = rank.get(a.id)
        const bRank = rank.get(b.id)
        if (aRank === undefined && bRank === undefined) return 0
        if (aRank === undefined) return 1
        if (bRank === undefined) return -1
        return aRank - bRank
      })
      .map((item) => item.id)
    self.postMessage({ type: 'results', requestId: event.data.requestId, ids: results })
  }
}
