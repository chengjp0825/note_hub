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
    // 词表可以先于题目扩充。仅展示全库中已经有题的分类，保持词表顺序。
    topics: Object.keys(taxonomy.topics)
      .filter(name => topics.has(name))
      .map(name => ({ name, count: topics.get(name) })),
    tags: taxonomy.tags.filter(tag => tags.has(tag.slug))
      .map(({ slug, label }) => ({ slug, label, count: tags.get(slug) })),
    hardwareModules: taxonomy.hardware_modules
      .map((slug) => ({ slug, count: hardwareModules.get(slug) || 0 })),
    clusters: taxonomy.clusters
      .map((slug) => ({ slug, count: clusters.get(slug) || 0 }))
  }
}

function increment(counts, key) {
  counts.set(key, (counts.get(key) || 0) + 1)
}
