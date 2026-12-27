import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
import { computeQuestionBankStats } from './question-bank-stats.mjs'
import { loadTaxonomy } from '../../../scripts/question-bank-taxonomy.mjs'

const repoRoot = process.cwd()
const indexFile = path.join(repoRoot, 'docs/.vitepress/generated/question-bank/index.json')
const questionDir = path.join(repoRoot, 'content/question-bank')

export function readQuestionBankIndex() {
  return JSON.parse(fs.readFileSync(indexFile, 'utf8'))
}

export function readQuestionBankStats() {
  if (fs.existsSync(indexFile)) {
    const index = readQuestionBankIndex()
    if (index.schemaVersion === 2 && index.stats) return index.stats
  }

  const { taxonomy } = loadTaxonomy(repoRoot)
  const questions = fs.readdirSync(questionDir)
    .filter((name) => /\.ya?ml$/i.test(name))
    .sort()
    .map((name) => parse(fs.readFileSync(path.join(questionDir, name), 'utf8')))

  return computeQuestionBankStats(questions, taxonomy)
}
