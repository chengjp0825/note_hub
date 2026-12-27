import { defineLoader } from 'vitepress'
import { readQuestionBankIndex } from './.vitepress/lib/question-bank-config-data.mjs'

export declare const data: ReturnType<typeof load>

function load() {
  const { companies, roles, totalQuestions } = readQuestionBankIndex().stats
  return {
    companies: companies.map(({ name, count }) => ({ name, count })),
    roleCount: roles.length,
    totalQuestions
  }
}

export default defineLoader({
  watch: ['./.vitepress/generated/question-bank/index.json'],
  load
})
