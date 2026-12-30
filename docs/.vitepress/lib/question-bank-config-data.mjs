import fs from 'node:fs'
import path from 'node:path'
import { computeQuestionBankStats } from './question-bank-stats.mjs'
import { readQuestionBankInput } from '../../../scripts/question-bank-input.mjs'

const repoRoot = process.cwd()
const indexFile = path.join(repoRoot, 'docs/.vitepress/generated/question-bank/index.json')

export function readQuestionBankIndex() {
  return JSON.parse(fs.readFileSync(indexFile, 'utf8'))
}

export function readQuestionBankStats() {
  if (fs.existsSync(indexFile)) {
    const index = readQuestionBankIndex()
    if (index.schemaVersion === 2 && index.stats) return index.stats
  }

  const { questions, taxonomy } = readQuestionBankInput()
  return computeQuestionBankStats(questions, taxonomy)
}
