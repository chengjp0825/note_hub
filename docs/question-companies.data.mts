import { defineLoader } from 'vitepress'
import { readQuestionBankIndex } from './.vitepress/lib/question-bank-config-data.mjs'

export declare const data: ReturnType<typeof load>

function load() {
  const { questions, stats } = readQuestionBankIndex()
  // 跨公司题在各公司分别计数，页首只统计有面经的唯一题目及其适用岗位。
  const interviews = questions.filter(q => q.companies.length > 0)
  return {
    companies: stats.companies.map(({ name, count }) => ({ name, count })),
    roleCount: new Set(interviews.flatMap(q => q.roles)).size,
    totalQuestions: interviews.length
  }
}

export default defineLoader({
  watch: ['./.vitepress/generated/question-bank/index.json'],
  load
})
