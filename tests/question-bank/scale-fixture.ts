import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { QuestionBankIndex } from '../../docs/.vitepress/lib/question-bank-client.ts'

export const root = resolve(process.env.NOTEHUB_GENERATED ?? 'docs/.vitepress/generated/question-bank')
export const index: QuestionBankIndex = JSON.parse(readFileSync(resolve(root, 'index.json'), 'utf8'))

export function scaledIndex(scale: number): QuestionBankIndex {
  const questions = Array.from({ length: scale }, (_, i) => i === 0 ? index.questions :
    index.questions.map(item => ({
      ...item,
      id: `${item.id}#${i}`,
      sources: item.sources.map(source => ({
        ...source, questionBankIds: source.questionBankIds.map(id => `${id}#${i}`)
      }))
    }))).flat()
  // 只扩充检索语料，保留原有别名、维度统计和详情引用，不生成可发布的数据。
  return { ...index, questions, stats: { ...index.stats, totalQuestions: questions.length } }
}
