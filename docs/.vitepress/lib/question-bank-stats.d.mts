export interface QuestionBankStats {
  totalQuestions: number
  companies: { name: string; count: number }[]
  roles: { name: string; count: number }[]
  topics: { name: string; count: number }[]
  tags: { slug: string; label: string; count: number }[]
  hardwareModules: { slug: string; count: number }[]
  clusters: { slug: string; count: number }[]
}

export function computeQuestionBankStats(
  questions: Array<{
    companies: string[]
    roles: string[]
    topic: string
    tagSlugs: string[]
    hardware_modules: string[]
    cluster: string | null
  }>,
  taxonomy: {
    topics: Record<string, unknown>
    tags: { slug: string; label: string }[]
    hardware_modules: string[]
    clusters: string[]
  }
): QuestionBankStats
