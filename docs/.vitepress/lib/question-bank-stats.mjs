export function computeQuestionBankStats(questions, taxonomy) {
  const companies = new Map()
  const roles = new Map()
  const topics = new Map()
  const tags = new Map()
  const hardwareModules = new Map()
  const clusters = new Map()

  for (const question of questions) {
    for (const company of new Set(question.companies)) increment(companies, company)
    for (const role of new Set(question.roles)) increment(roles, role)
    increment(topics, question.topic)
    for (const slug of new Set(question.tagSlugs)) increment(tags, slug)
    for (const module of new Set(question.hardware_modules)) increment(hardwareModules, module)
    if (question.cluster) increment(clusters, question.cluster)
  }

  return {
    totalQuestions: questions.length,
    companies: [...companies]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
    roles: [...roles]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    topics: Object.keys(taxonomy.topics)
      .map((name) => ({ name, count: topics.get(name) || 0 })),
    tags: taxonomy.tags.map(({ slug, label }) => ({ slug, label, count: tags.get(slug) || 0 })),
    hardwareModules: taxonomy.hardware_modules
      .map((slug) => ({ slug, count: hardwareModules.get(slug) || 0 })),
    clusters: taxonomy.clusters
      .map((slug) => ({ slug, count: clusters.get(slug) || 0 }))
  }
}

function increment(counts, key) {
  counts.set(key, (counts.get(key) || 0) + 1)
}
