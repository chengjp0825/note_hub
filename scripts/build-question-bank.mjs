import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { computeContentVersion } from '../docs/.vitepress/lib/question-bank-version.mjs'
import path from 'node:path'
import { parse } from 'yaml'
import { extractAnswerPoints } from '../docs/.vitepress/lib/question-bank-markdown.mjs'
import { computeQuestionBankStats } from '../docs/.vitepress/lib/question-bank-stats.mjs'
import { loadTaxonomy } from './question-bank-taxonomy.mjs'
import { assertKeys, assertObject, fail, flatId, requiredString, stringArray } from './question-bank-validation.mjs'

const startedAt = process.hrtime.bigint()
const repoRoot = process.cwd()
const sourceDir = path.join(repoRoot, 'content/question-bank')
const rawSourceDir = path.join(repoRoot, 'content/question-bank-raw')
const probesFile = path.join(repoRoot, 'content/interview-probes.yaml')
const indexOutputDir = path.join(repoRoot, 'docs/.vitepress/generated/question-bank')
const detailsOutputDir = path.join(repoRoot, 'docs/public/generated/question-bank')
const validRoles = new Set(['hardware', 'embedded-linux', 'embedded-mcu', 'fpga'])
const questionKeys = new Set([
  'id', 'question', 'roles', 'companies', 'topic', 'tagSlugs', 'answers',
  'hardware_modules', 'design_stages', 'interview_role', 'depth', 'cluster', 'aliases'
])
const rawRootKeys = new Set([
  'company', 'location', 'role', 'year', 'round', 'platform', 'url',
  'author', 'source_type', 'transcription', 'questions'
])
const rawQuestionKeys = new Set(['raw_question', 'classification', 'question_bank_ids', 'probe_ids'])
const probeRootKeys = new Set(['version', 'probes'])
const probeKeys = new Set([
  'id', 'prompt', 'hardware_modules', 'topics', 'roles',
  'required_evidence', 'followups', 'tags'
])
const allowedClassifications = new Set(['GENERAL', 'GENERALIZABLE', 'PROJECT', 'BEHAVIORAL'])
const homepageBlocklist = new Set([
  'https://docs.kernel.org/',
  'https://www.ti.com/power-management/overview.html'
])

function optionalString(value, field, file) {
  if (value === null || value === undefined) return null
  return requiredString(value, field, file)
}

function parseHttpsUrl(value, field, file, { blockHomepages = false } = {}) {
  if (value === null || value === undefined) return null
  const source = requiredString(value, field, file)
  let url
  try {
    url = new URL(source)
  } catch {
    fail(file, `${field} must be a valid absolute URL`)
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    fail(file, `${field} must be a credential-free HTTPS URL`)
  }
  if (blockHomepages && (url.pathname === '/' || homepageBlocklist.has(url.href))) {
    fail(file, `${field} must not point to a generic homepage: ${url.href}`)
  }
  return url.href
}

function validateMarkdownLinks(answer, field, file) {
  if (/https?:\/\/\S+/i.test(answer) && /http:\/\/\S+/i.test(answer)) fail(file, `${field} contains a non-HTTPS URL`)
  const links = [...answer.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)]
  const linkedUrls = new Set()
  for (const [, target] of links) {
    const normalized = parseHttpsUrl(target, field, file, { blockHomepages: true })
    linkedUrls.add(normalized)
  }
  const bareUrls = [...answer.matchAll(/https?:\/\/[^\s)>\]]+/g)].map((match) => match[0].replace(/[.,;。；]+$/, ''))
  for (const target of bareUrls) {
    const normalized = parseHttpsUrl(target, field, file, { blockHomepages: true })
    if (!linkedUrls.has(normalized)) fail(file, `${field} URLs must use Markdown links`)
  }
}

function normalizeAnswer(value, field, file) {
  if (typeof value !== 'string' || !value.trim()) fail(file, `${field} must be a non-empty string`)
  if (value.includes('参考回答：')) fail(file, `${field} uses the retired "参考回答：" format`)
  if (/\$\$|\\\(|\\\[/.test(value)) fail(file, `${field} contains unsupported mathematical markup`)
  const lines = value.trim().split(/\r?\n/)
  if (lines[0] !== '## 作答要点') fail(file, `${field} must start with "## 作答要点"`)
  const body = lines.slice(1)
  while (body.length && body.at(-1) === '') body.pop()
  if (body.some((line) => !line.trim() || !line.startsWith('- '))) {
    fail(file, `${field} must contain only flat, non-empty list items below its heading`)
  }
  const points = body.map((line) => line.slice(2).trim())
  if (points.length < 3 || points.length > 6 || points.some((point) => !point)) {
    fail(file, `${field} must contain three to six non-empty flat list items`)
  }
  const substantivePoints = extractAnswerPoints(`## 作答要点\n${points.map((point) => `- ${point}`).join('\n')}`)
  if (substantivePoints.length < 3 || substantivePoints.length > 6) {
    fail(file, `${field} must contain three to six substantive answer points excluding the trailing reference bullet`)
  }
  if (points.some((point) => /\b(?:TODO|TBD|PLACEHOLDER|待补充|待填写|占位)\b/i.test(point))) {
    fail(file, `${field} contains placeholder content`)
  }
  validateMarkdownLinks(value, field, file)
  return `## 作答要点\n${points.map((point) => `- ${point}`).join('\n')}`
}

function sourceRounds(round, questionId, file) {
  const rounds = Array.isArray(round) ? round : [round]
  if (rounds.some((item) => typeof item !== 'string' || !item.trim())) {
    fail(file, 'round must be a non-empty string or string array')
  }
  if (rounds.length === 1) return rounds
  const match = questionId.match(/-round(\d+)-/)
  if (!match) return rounds
  const selected = rounds[Number(match[1]) - 1]
  return selected ? [selected] : rounds
}

function loadProbes(taxonomy) {
  const raw = parse(fs.readFileSync(probesFile, 'utf8'))
  assertKeys(raw, ['version', 'probes'], probeRootKeys, 'probe document', probesFile)
  if (raw.version !== 1 || !Array.isArray(raw.probes)) fail(probesFile, 'version must be 1 and probes must be an array')
  const probes = new Map()
  for (const probe of raw.probes) {
    assertKeys(probe, ['id', 'prompt', 'hardware_modules', 'roles', 'required_evidence', 'followups'],
      probeKeys, 'probe', probesFile)
    const id = requiredString(probe.id, 'probe.id', probesFile)
    if (!flatId.test(id) || probes.has(id)) fail(probesFile, `probe id is invalid or duplicated: ${id}`)
    requiredString(probe.prompt, `probes.${id}.prompt`, probesFile)
    stringArray(probe.hardware_modules, `probes.${id}.hardware_modules`, probesFile, { allowEmpty: true, allowedValues: taxonomy.modules })
    stringArray(probe.roles, `probes.${id}.roles`, probesFile, { allowedValues: validRoles })
    stringArray(probe.required_evidence, `probes.${id}.required_evidence`, probesFile)
    stringArray(probe.followups, `probes.${id}.followups`, probesFile)
    if (probe.topics !== undefined) stringArray(probe.topics, `probes.${id}.topics`, probesFile, { allowedValues: new Set(taxonomy.topicTags.keys()) })
    if (probe.tags !== undefined) stringArray(probe.tags, `probes.${id}.tags`, probesFile, { allowedValues: new Set(taxonomy.tagBySlug.keys()) })
    probes.set(id, probe)
  }
  if (probes.size !== 9) fail(probesFile, 'exactly nine canonical interview probes are required')
  return probes
}

function loadSources(taxonomy, questionIds, probeIds) {
  if (!fs.existsSync(rawSourceDir)) throw new Error(`[question-bank] Source directory does not exist: ${path.relative(repoRoot, rawSourceDir)}`)
  const sources = new Map()
  const probeSources = new Map()
  let rawCount = 0
  const files = fs.readdirSync(rawSourceDir).filter((name) => /\.ya?ml$/i.test(name)).sort().map((name) => path.join(rawSourceDir, name))
  const rootRequired = new Set(['company', 'role', 'year', 'round', 'platform', 'url', 'author', 'source_type', 'transcription', 'questions'])
  for (const file of files) {
    const raw = parse(fs.readFileSync(file, 'utf8'))
    assertKeys(raw, rootRequired, rawRootKeys, 'raw source', file)
    requiredString(raw.company, 'company', file)
    if (raw.location !== undefined) requiredString(raw.location, 'location', file)
    requiredString(raw.role, 'role', file)
    requiredString(raw.platform, 'platform', file)
    requiredString(raw.author, 'author', file)
    requiredString(raw.source_type, 'source_type', file)
    requiredString(raw.transcription, 'transcription', file)
    if (raw.year !== null && (!Number.isInteger(raw.year) || raw.year < 2000 || raw.year > 2100)) {
      fail(file, 'year must be an integer between 2000 and 2100 or null')
    }
    if (!Array.isArray(raw.round) && typeof raw.round !== 'string') fail(file, 'round must be a string or string array')
    if (raw.url !== null) parseHttpsUrl(raw.url, 'url', file)
    if (!Array.isArray(raw.questions)) fail(file, 'questions must be an array')
    for (const item of raw.questions) {
      rawCount += 1
      assertKeys(item, ['raw_question', 'classification', 'question_bank_ids'], rawQuestionKeys, 'raw question', file)
      const rawQuestion = requiredString(item.raw_question, 'raw_question', file)
      if (!allowedClassifications.has(item.classification)) fail(file, `classification is invalid for raw question: ${rawQuestion}`)
      const ids = stringArray(item.question_bank_ids, 'question_bank_ids', file, { allowEmpty: true })
      const probes = item.probe_ids === undefined
        ? []
        : stringArray(item.probe_ids, 'probe_ids', file, { allowEmpty: true })
      if (ids.length && !['GENERAL', 'GENERALIZABLE'].includes(item.classification)) {
        fail(file, `classification ${item.classification} cannot be linked to a formal question`)
      }
      const source = {
        rawQuestion,
        classification: item.classification,
        company: raw.company,
        role: raw.role,
        rounds: sourceRounds(raw.round, ids[0] || '', file),
        year: raw.year,
        location: raw.location ?? null,
        platform: raw.platform,
        url: raw.url ? new URL(raw.url).href : null,
        author: raw.author,
        sourceType: raw.source_type,
        transcription: raw.transcription,
        questionBankIds: ids,
        probeIds: probes
      }
      for (const id of ids) {
        if (!questionIds.has(id)) fail(file, `question_bank_ids references missing formal question "${id}"`)
        const entries = sources.get(id) || []
        entries.push(source)
        sources.set(id, entries)
      }
      for (const id of probes) {
        if (!probeIds.has(id)) fail(file, `probe_ids references missing probe "${id}"`)
        const entries = probeSources.get(id) || []
        entries.push(source)
        probeSources.set(id, entries)
      }
    }
  }
  return { sources, probeSources, rawCount }
}

function normalizeQuestion(question, file, taxonomy, aliases) {
  assertKeys(question,
    ['id', 'question', 'roles', 'companies', 'topic', 'tagSlugs', 'answers', 'hardware_modules', 'design_stages', 'interview_role', 'depth', 'cluster'],
    questionKeys, 'question', file)
  const id = requiredString(question.id, 'id', file)
  if (!flatId.test(id)) fail(file, 'id must be lowercase kebab-case')
  if (path.basename(file, path.extname(file)) !== id) fail(file, 'filename must match id')
  const normalizedQuestion = requiredString(question.question, 'question', file)
  const normalizedRoles = stringArray(question.roles, 'roles', file, { allowedValues: validRoles })
  const normalizedCompanies = stringArray(question.companies, 'companies', file)
  if (!taxonomy.topicTags.has(question.topic)) fail(file, 'topic must exist in the controlled taxonomy')
  const tagSlugs = stringArray(question.tagSlugs, 'tagSlugs', file, { allowedValues: new Set(taxonomy.tagBySlug.keys()) })
  const tags = tagSlugs.map((slug) => taxonomy.tagBySlug.get(slug).label)
  if (tagSlugs.length > 3) fail(file, 'a question may have at most three tags')
  const allowedTopicTags = taxonomy.topicTags.get(question.topic)
  if (tagSlugs.some((slug) => !allowedTopicTags.has(slug))) fail(file, `tagSlugs must belong to topic "${question.topic}"`)
  const modules = stringArray(question.hardware_modules, 'hardware_modules', file, { allowEmpty: true, allowedValues: taxonomy.modules })
  const stages = stringArray(question.design_stages, 'design_stages', file, { allowedValues: taxonomy.stages })
  if (!taxonomy.roles.has(question.interview_role)) fail(file, 'interview_role is not in the controlled taxonomy')
  if (!taxonomy.depths.has(question.depth)) fail(file, 'depth is not in the controlled taxonomy')
  if (question.cluster !== null && !taxonomy.clusters.has(question.cluster)) fail(file, 'cluster is not in the controlled taxonomy or must be null')
  const questionAliases = question.aliases === undefined
    ? []
    : stringArray(question.aliases, 'aliases', file)
  if (questionAliases.some((alias) => !flatId.test(alias))) fail(file, 'aliases must be lowercase kebab-case IDs')
  for (const alias of questionAliases) {
    if (alias === id || aliases.has(alias)) fail(file, `alias "${alias}" conflicts with a formal ID or another alias`)
    aliases.set(alias, id)
  }
  assertObject(question.answers, 'answers', file)
  const answerRoles = Object.keys(question.answers)
  if (answerRoles.length !== normalizedRoles.length ||
    normalizedRoles.some((role) => !Object.hasOwn(question.answers, role)) ||
    answerRoles.some((role) => !normalizedRoles.includes(role))) {
    fail(file, 'answers keys must exactly match roles')
  }
  const normalizedAnswers = Object.fromEntries([...normalizedRoles].sort().map((role) => [
    role,
    normalizeAnswer(question.answers[role], `answers.${role}`, file)
  ]))
  return {
    id, question: normalizedQuestion, roles: normalizedRoles, companies: normalizedCompanies,
    topic: question.topic, tags, tagSlugs, answerViews: Object.keys(normalizedAnswers),
    answers: normalizedAnswers, hardware_modules: modules, design_stages: stages,
    interview_role: question.interview_role, depth: question.depth, cluster: question.cluster,
    aliases: questionAliases
  }
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function main() {
  const taxonomy = loadTaxonomy(repoRoot)
  const probes = loadProbes(taxonomy)
  if (!fs.existsSync(sourceDir)) throw new Error(`[question-bank] Source directory does not exist: ${path.relative(repoRoot, sourceDir)}`)
  const files = fs.readdirSync(sourceDir).filter((name) => /\.ya?ml$/i.test(name)).sort().map((name) => path.join(sourceDir, name))
  if (files.length === 0) throw new Error('[question-bank] No YAML question files found')

  const ids = new Set()
  const aliases = new Map()
  const normalizedQuestions = []
  const questionData = new Map()
  for (const file of files) {
    const data = parse(fs.readFileSync(file, 'utf8'))
    const question = normalizeQuestion(data, file, taxonomy, aliases)
    if (ids.has(question.id)) fail(file, `duplicate id "${question.id}"`)
    ids.add(question.id)
    normalizedQuestions.push({ file, question })
    questionData.set(question.id, question)
  }
  for (const alias of aliases.keys()) {
    if (ids.has(alias)) throw new Error(`[question-bank] alias "${alias}" conflicts with a formal question ID`)
  }

  const duplicateQuestions = new Map()
  for (const { file, question } of normalizedQuestions) {
    const normalized = question.question.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '')
    const prior = duplicateQuestions.get(normalized)
    if (prior) fail(file, `question duplicates ${path.relative(repoRoot, prior)}`)
    duplicateQuestions.set(normalized, file)
  }

  const { sources, probeSources, rawCount } = loadSources(taxonomy, ids, new Set(probes.keys()))
  const clusterCounts = new Map()
  const index = []
  const questionsPerShard = 16
  const shardCount = Math.ceil(files.length / questionsPerShard)
  const shards = Array.from({ length: shardCount }, () => ({ version: 1, schemaVersion: 2, questions: {} }))
  for (const [questionIndex, { file, question }] of normalizedQuestions.entries()) {
    const questionSources = sources.get(question.id) || []
    if (questionSources.length === 0) fail(file, 'must have at least one matching raw question source')
    if (question.cluster !== null) clusterCounts.set(question.cluster, (clusterCounts.get(question.cluster) || 0) + 1)
    const shard = Math.floor(questionIndex / questionsPerShard)
    index.push({
      id: question.id, question: question.question, roles: question.roles,
      companies: question.companies, topic: question.topic, tags: question.tags,
      tagSlugs: question.tagSlugs, answerViews: question.answerViews, sources: questionSources,
      hardware_modules: question.hardware_modules, design_stages: question.design_stages,
      interview_role: question.interview_role, depth: question.depth, cluster: question.cluster,
      aliases: question.aliases, shard
    })
    shards[shard].questions[question.id] = {
      answers: question.answers,
      answerPoints: Object.fromEntries(
        Object.entries(question.answers).map(([role, answer]) => [role, extractAnswerPoints(answer)])
      ),
      hardware_modules: question.hardware_modules,
      design_stages: question.design_stages,
      interview_role: question.interview_role,
      depth: question.depth,
      cluster: question.cluster,
      aliases: question.aliases
    }
  }
  for (const cluster of taxonomy.clusters) {
    const count = clusterCounts.get(cluster) || 0
    if (count < 2) throw new Error(`[question-bank] cluster "${cluster}" has ${count} question(s); at least two are required`)
  }
  for (const cluster of clusterCounts.keys()) {
    if (!taxonomy.clusters.has(cluster)) throw new Error(`[question-bank] question references unregistered cluster "${cluster}"`)
  }
  for (const id of probes.keys()) {
    if (!probeSources.has(id)) fail(probesFile, `probe "${id}" has no raw source association`)
  }

  fs.rmSync(indexOutputDir, { recursive: true, force: true })
  fs.rmSync(detailsOutputDir, { recursive: true, force: true })
  fs.mkdirSync(indexOutputDir, { recursive: true })
  fs.mkdirSync(detailsOutputDir, { recursive: true })
  const aliasObject = Object.fromEntries([...aliases].sort(([a], [b]) => a.localeCompare(b)))
  const indexPayload = {
    version: 1,
    schemaVersion: 2,
    questions: index.sort((a, b) => a.id.localeCompare(b.id)),
    aliases: aliasObject,
    stats: computeQuestionBankStats(index, taxonomy.taxonomy)
  }
  const contentVersion = computeContentVersion(indexPayload, shards, createHash('sha256'))
  writeJson(path.join(indexOutputDir, 'index.json'), { ...indexPayload, contentVersion })
  writeJson(path.join(indexOutputDir, 'probes.json'), {
    version: 1,
    schemaVersion: 2,
    probes: [...probes.values()]
  })
  shards.forEach((shard, index) => {
    const name = `details-${String(index).padStart(2, '0')}.json`
    writeJson(path.join(detailsOutputDir, name), { ...shard, contentVersion })
  })
  const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6
  console.log(`[question-bank] Built ${files.length} questions, ${rawCount} raw records, ${probes.size} probes into 1 index and ${shardCount} detail shards in ${elapsedMs.toFixed(1)} ms.`)
}

main()
