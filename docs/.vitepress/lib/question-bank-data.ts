import { withBase } from 'vitepress'
import { fetchQuestionDetail, requireContentVersion } from './question-bank-version.mjs'
import {
  createQuestionBankClient,
  type InterviewProbes,
  type QuestionBankIndex,
  type QuestionDetailShard
} from './question-bank-client'

export const questionBankClient = createQuestionBankClient({
  async loadIndex() {
    const module = await import('../generated/question-bank/index.json?question-bank-schema=2')
    requireContentVersion(module.default)
    return module.default as QuestionBankIndex
  },
  async loadProbes() {
    const module = await import('../generated/question-bank/probes.json?question-bank-schema=2')
    return module.default as InterviewProbes
  },
  async loadDetails(shard) {
    const part = String(shard).padStart(2, '0')
    const url = withBase(`/generated/question-bank/details-${part}.json`)
    return await fetchQuestionDetail(url, await questionBankClient.loadIndex()) as QuestionDetailShard
  }
})
