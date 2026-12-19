import { withBase } from 'vitepress'
import {
  createQuestionBankClient,
  type InterviewProbes,
  type QuestionBankIndex,
  type QuestionDetailShard
} from './question-bank-client'

export const questionBankClient = createQuestionBankClient({
  async loadIndex() {
    const module = await import('../generated/question-bank/index.json?question-bank-schema=2')
    return module.default as QuestionBankIndex
  },
  async loadProbes() {
    const module = await import('../generated/question-bank/probes.json?question-bank-schema=2')
    return module.default as InterviewProbes
  },
  async loadDetails(shard) {
    const part = String(shard).padStart(2, '0')
    const response = await fetch(withBase(`/generated/question-bank/details-${part}.json`))
    if (!response.ok) {
      throw new Error(`Failed to load question detail shard ${part}: HTTP ${response.status}`)
    }
    return await response.json() as QuestionDetailShard
  }
})
