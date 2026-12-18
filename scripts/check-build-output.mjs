import fs from 'node:fs'
import path from 'node:path'

const repoRoot = process.cwd()
const distDir = path.join(repoRoot, 'docs/.vitepress/dist')
const questionPage = path.join(distDir, 'question-bank/index.html')
const detailsDir = path.join(distDir, 'generated/question-bank')
const generatedDir = path.join(repoRoot, 'docs/.vitepress/generated/question-bank')
const indexFile = path.join(generatedDir, 'index.json')
const probesFile = path.join(generatedDir, 'probes.json')

if (!fs.existsSync(questionPage)) throw new Error('[build-check] Missing question-bank/index.html')
if (!fs.existsSync(detailsDir)) throw new Error('[build-check] Missing generated question-bank details')
if (!fs.existsSync(indexFile)) throw new Error('[build-check] Missing generated question-bank index')
if (!fs.existsSync(probesFile)) throw new Error('[build-check] Missing generated interview probes')

const indexPayload = JSON.parse(fs.readFileSync(indexFile, 'utf8'))
if (indexPayload.version !== 1 || indexPayload.schemaVersion !== 2 ||
  !Array.isArray(indexPayload.questions) || !indexPayload.stats ||
  indexPayload.stats.totalQuestions !== indexPayload.questions.length) {
  throw new Error('[build-check] Invalid question-bank index schema or stats')
}

const probesPayload = JSON.parse(fs.readFileSync(probesFile, 'utf8'))
if (probesPayload.version !== 1 || probesPayload.schemaVersion !== 2 ||
  !Array.isArray(probesPayload.probes) || probesPayload.probes.length === 0) {
  throw new Error('[build-check] Invalid or empty interview probes artifact')
}

const html = fs.readFileSync(questionPage, 'utf8')
if (/rel="modulepreload"[^>]+(?:details-|mathjax)/.test(html)) {
  throw new Error('[build-check] Question page eagerly preloads answer details or MathJax')
}

const detailFiles = fs.readdirSync(detailsDir).filter((name) => /^details-\d+\.json$/.test(name)).sort()
if (detailFiles.length === 0) throw new Error('[build-check] No question detail shards were generated')

for (const name of detailFiles) {
  const payload = JSON.parse(fs.readFileSync(path.join(detailsDir, name), 'utf8'))
  if (payload.version !== 1 || payload.schemaVersion !== 2 ||
    !payload.questions || typeof payload.questions !== 'object') {
    throw new Error(`[build-check] Invalid question detail shard: ${name}`)
  }
  if (Object.keys(payload.questions).length === 0) {
    throw new Error(`[build-check] Empty question detail shard: ${name}`)
  }
  for (const [id, question] of Object.entries(payload.questions)) {
    const roles = Object.keys(question.answers || {})
    if (!roles.length || roles.some((role) => !Array.isArray(question.answerPoints?.[role]) ||
      question.answerPoints[role].length === 0)) {
      throw new Error(`[build-check] Missing answer points in ${name} for ${id}`)
    }
  }
}

const forbiddenPublicDir = path.join(distDir, 'question-bank')
const forbiddenPublicFiles = fs.existsSync(forbiddenPublicDir)
  ? fs.readdirSync(forbiddenPublicDir).filter((name) => /^details-\d+\.json$|^(?:index|probes)\.json$/.test(name))
  : []
if (forbiddenPublicFiles.length > 0) {
  throw new Error(`[build-check] Stale question-bank JSON remains in the public route: ${forbiddenPublicFiles.join(', ')}`)
}

console.log(`[build-check] Verified ${detailFiles.length} lazy question detail shards and ${probesPayload.probes.length} interview probes.`)
