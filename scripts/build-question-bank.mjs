import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { computeContentVersion } from '../docs/.vitepress/lib/question-bank-version.mjs'
import path from 'node:path'
import { extractAnswerPoints } from '../docs/.vitepress/lib/question-bank-markdown.mjs'
import { computeQuestionBankStats } from '../docs/.vitepress/lib/question-bank-stats.mjs'
import { readQuestionBankInput } from './question-bank-input.mjs'

const startedAt = process.hrtime.bigint()
const repoRoot = process.cwd()
const indexOutputDir = path.join(repoRoot, 'docs/.vitepress/generated/question-bank')
const detailsOutputDir = path.join(repoRoot, 'docs/public/generated/question-bank')

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function main() {
  const { questions, aliases, probes, rawCount, taxonomy } = readQuestionBankInput()
  const index = []
  const questionsPerShard = 16
  const shardCount = Math.ceil(questions.length / questionsPerShard)
  const shards = Array.from({ length: shardCount }, () => ({ version: 1, schemaVersion: 2, questions: {} }))
  for (const [questionIndex, question] of questions.entries()) {
    const shard = Math.floor(questionIndex / questionsPerShard)
    index.push({
      id: question.id, question: question.question, roles: question.roles,
      companies: question.companies, topic: question.topic, tags: question.tags,
      tagSlugs: question.tagSlugs, answerViews: question.answerViews, sources: question.sources,
      origin: question.origin, basis: question.basis,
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
    stats: computeQuestionBankStats(index, taxonomy)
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
  console.log(`[question-bank] Built ${questions.length} questions, ${rawCount} raw records, ${probes.size} probes into 1 index and ${shardCount} detail shards in ${elapsedMs.toFixed(1)} ms.`)
}

main()
