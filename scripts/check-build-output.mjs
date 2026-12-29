import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { computeContentVersion, requireContentVersion } from '../docs/.vitepress/lib/question-bank-version.mjs'
import { questionOriginError } from '../docs/.vitepress/lib/question-bank-origin.mjs'
import path from 'node:path'
import { readQuestionBankInput } from './question-bank-input.mjs'
import { checkQuestionPractice } from './question-links.mjs'
import { practiceArticles } from '../tests/question-bank/practice-articles.mjs'
import { approved, verifyIds } from '../tests/question-bank/review.mjs'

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
const contentVersion = requireContentVersion(indexPayload)
// 构建后若只重新生成了源索引和公开分片，页面代码仍可能引用旧版本。
const assets = path.join(distDir, 'assets')
const scripts = fs.readdirSync(assets, { recursive: true }).filter(file => file.endsWith('.js'))
const indexFiles = scripts.filter(file => fs.readFileSync(path.join(assets, file), 'utf8').includes(contentVersion))
if (!indexFiles.length) throw new Error('[build-check] Question bank contentVersion missing from client bundle')
const renderers = scripts.filter(file => /^QuestionAnswer\.[\w-]+\.js$/.test(path.basename(file)))
if (!renderers.length) throw new Error('[build-check] Missing lazy QuestionAnswer chunk')
if (indexPayload.version !== 1 || indexPayload.schemaVersion !== 2 ||
  !Array.isArray(indexPayload.questions) || !indexPayload.stats ||
  indexPayload.stats.totalQuestions !== indexPayload.questions.length) {
  throw new Error('[build-check] Invalid question-bank index schema or stats')
}

const indexById = new Map()
for (const question of indexPayload.questions) {
  if (!question || typeof question.id !== 'string' || !Number.isInteger(question.shard) ||
    question.shard < 0 || indexById.has(question.id)) {
    throw new Error('[build-check] Invalid or duplicate question entry in index')
  }
  const error = questionOriginError(question)
  if (error) throw new Error(`[build-check] ${question.id}: ${error}`)
  indexById.set(question.id, question)
}

verifyIds([...indexById.keys()], '题库索引')
const sourceById = new Map(readQuestionBankInput().questions.map(q => [q.id, q]))
verifyIds([...sourceById.keys()], '源题库')
for (const { path: url, id, questions } of practiceArticles) {
  const html = fs.readFileSync(path.join(distDir, url), 'utf8')
  checkQuestionPractice(url.slice(1).replace(/\.html$/, '.md'), { knowledge: { id, questions } }, html, '/', sourceById)
}

const probesPayload = JSON.parse(fs.readFileSync(probesFile, 'utf8'))
if (probesPayload.version !== 1 || probesPayload.schemaVersion !== 2 ||
  !Array.isArray(probesPayload.probes) || probesPayload.probes.length === 0) {
  throw new Error('[build-check] Invalid or empty interview probes artifact')
}
for (const probe of probesPayload.probes) {
  if (!probe || typeof probe.id !== 'string' || typeof probe.prompt !== 'string' ||
    !Array.isArray(probe.hardware_modules) || !Array.isArray(probe.roles) ||
    !Array.isArray(probe.required_evidence) || !Array.isArray(probe.followups)) {
    throw new Error('[build-check] Invalid interview probe entry')
  }
}

// 搜索、图表及缩放只能由用户操作或页面组件触发。逐页检查，防止打包配置重新发出提示。
const optionalChunks = /\/(?:VPLocalSearchBox|@localSearchIndex[^/"]*|Mermaid|mermaid\.core|medium-zoom\.esm)\.[\w-]+\.js/
for (const file of fs.readdirSync(distDir, { recursive: true }).filter(file => file.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(distDir, file), 'utf8')
  for (const [tag] of html.matchAll(/<(?:link|script)\s[^>]*>/g)) {
    if (tag.startsWith('<link') && !/\srel="(?:modulepreload|preload|prefetch)"/.test(tag)) continue
    if (optionalChunks.test(tag)) throw new Error(`[build-check] Unexpected eager asset in ${file}: ${tag}`)
  }
}

// 入口页面可预加载自身脚本，但答案组件和非练习页的完整索引必须等到用户操作。
for (const name of ['index', 'companies']) {
  const html = fs.readFileSync(path.join(distDir, 'question-bank', name + '.html'), 'utf8')
  const forbidden = name === 'companies' ? [...renderers, ...indexFiles] : renderers
  for (const [tag] of html.matchAll(/<link\s[^>]*>/g)) {
    if (!/\srel="(?:modulepreload|preload|prefetch)"/.test(tag)) continue
    if (/details-|mathjax/i.test(tag) || forbidden.some(file => tag.includes('/' + path.basename(file)))) {
      throw new Error(`[build-check] Unexpected preload in question-bank/${name}.html: ${tag}`)
    }
  }
}

// 浏览器水合可能补回 SSR 遗漏的公式，直接检查静态文章。
const article = fs.readFileSync(path.join(distDir, 'should-know/si-pi/ac-coupling.html'), 'utf8')
const formulas = article.match(/<mjx-container\b[^>]*>[\s\S]*?<\/mjx-container>/g) ?? []
if (formulas.some(item => /<mjx-break\b[^>]*><\/mjx-break>/.test(item))) {
  throw new Error('[build-check] Missing MathJax inline spacing in ac-coupling.html')
}
const blocks = formulas.filter(item => /^<mjx-container[^>]* display="true"/.test(item))
if (!blocks.length || blocks.length === formulas.length ||
  blocks.some(item => !/^<mjx-container[^>]* tabindex="0"/.test(item)) ||
  formulas.some(item => !item.includes('<svg ') || !item.includes('<mjx-assistive-mml') ||
    item.includes('data-mml-node="merror"')) || !article.includes('id="mathjax-svg"')) {
  throw new Error('[build-check] Invalid inline or block MathJax output in ac-coupling.html')
}

const detailFiles = fs.readdirSync(detailsDir).filter((name) => /^details-\d+\.json$/.test(name))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
const shardSize = 16
if (!detailFiles.length || detailFiles.length !== Math.ceil(approved.length / shardSize)) {
  throw new Error('[build-check] Unexpected question detail shard count')
}

const detailIds = new Set()
const shards = []
for (const name of detailFiles) {
  const shardNumber = Number(name.match(/^details-(\d+)\.json$/)[1])
  const payload = JSON.parse(fs.readFileSync(path.join(detailsDir, name), 'utf8'))
  requireContentVersion(payload, contentVersion)
  shards.push(payload)
  if (payload.version !== 1 || payload.schemaVersion !== 2 ||
    !payload.questions || typeof payload.questions !== 'object' || Array.isArray(payload.questions)) {
    throw new Error(`[build-check] Invalid question detail shard: ${name}`)
  }
  const entries = Object.entries(payload.questions)
  if (shardNumber !== shards.length - 1 || entries.length !== Math.min(shardSize, approved.length - shardNumber * shardSize)) {
    throw new Error(`[build-check] Unexpected question detail shard number or length: ${name}`)
  }
  for (const [id, question] of entries) {
    if (detailIds.has(id)) throw new Error(`[build-check] Duplicate question detail: ${id}`)
    detailIds.add(id)
    const indexQuestion = indexById.get(id)
    if (!indexQuestion) throw new Error(`[build-check] Detail shard ${name} contains unknown question: ${id}`)
    if (indexQuestion.shard !== shardNumber) {
      throw new Error(`[build-check] Question ${id} is in shard ${shardNumber}, index declares shard ${indexQuestion.shard}`)
    }
    if (!question || typeof question.answers !== 'object' || question.answers === null ||
      Array.isArray(question.answers) || typeof question.answerPoints !== 'object' ||
      question.answerPoints === null || Array.isArray(question.answerPoints)) {
      throw new Error(`[build-check] Missing answers or answer points in ${name} for ${id}`)
    }
    const roles = Object.keys(question.answers)
    if (!roles.length || roles.some((role) => typeof question.answers[role] !== 'string' ||
      !question.answers[role].trim())) {
      throw new Error(`[build-check] Invalid answer text in ${name} for ${id}`)
    }
    if (roles.some((role) => !Array.isArray(question.answerPoints[role]) ||
      question.answerPoints[role].length < 3 || question.answerPoints[role].length > 6 ||
      question.answerPoints[role].some((point) => typeof point !== 'string' || !point.trim()))) {
      throw new Error(`[build-check] Invalid answer points in ${name} for ${id}`)
    }
    if (Object.keys(question.answerPoints).length !== roles.length ||
      roles.some((role) => !Object.hasOwn(question.answerPoints, role))) {
      throw new Error(`[build-check] Answer points keys mismatch in ${name} for ${id}`)
    }
    const indexAnswerViews = Array.isArray(indexQuestion.answerViews) ? indexQuestion.answerViews : []
    if (indexAnswerViews.length !== roles.length ||
      indexAnswerViews.some((role) => !roles.includes(role))) {
      throw new Error(`[build-check] Answer views mismatch between index and details for ${id}`)
    }
    for (const field of ['hardware_modules', 'design_stages', 'interview_role', 'depth', 'cluster', 'aliases']) {
      if (JSON.stringify(indexQuestion[field]) !== JSON.stringify(question[field])) {
        throw new Error(`[build-check] Field "${field}" mismatch between index and details for ${id}`)
      }
    }
  }
}

verifyIds([...detailIds], '题库详情')
if (computeContentVersion(indexPayload, shards, createHash('sha256')) !== contentVersion) {
  throw new Error('[build-check] Question bank content does not match contentVersion')
}
for (const id of indexById.keys()) {
  if (!detailIds.has(id)) throw new Error(`[build-check] Missing detail shard entry for question: ${id}`)
}
if (detailIds.size !== indexById.size) {
  throw new Error('[build-check] Detail entry count does not match index question count')
}

const forbiddenPublicDir = path.join(distDir, 'question-bank')
const forbiddenPublicFiles = fs.existsSync(forbiddenPublicDir)
  ? fs.readdirSync(forbiddenPublicDir).filter((name) => /^details-\d+\.json$|^(?:index|probes)\.json$/.test(name))
  : []
if (forbiddenPublicFiles.length > 0) {
  throw new Error(`[build-check] Stale question-bank JSON remains in the public route: ${forbiddenPublicFiles.join(', ')}`)
}

console.log(`[build-check] Verified ${detailFiles.length} lazy question detail shards and ${probesPayload.probes.length} interview probes.`)
