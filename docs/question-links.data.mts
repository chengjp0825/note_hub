import { createContentLoader } from 'vitepress'
import { readQuestionBankIndex } from './.vitepress/lib/question-bank-config-data.mjs'
import { buildQuestionLinks, indexQuestionLinks, questionLinkPatterns } from '../scripts/question-links.mjs'

export declare const data: ReturnType<typeof indexQuestionLinks>

const indexPath = '.vitepress/generated/question-bank/index.json'

// 完整题库只在构建端读取，文章和抽屉共用精简的关联索引。
export default createContentLoader([...questionLinkPatterns, indexPath], {
  transform(entries) {
    return indexQuestionLinks(buildQuestionLinks(entries, readQuestionBankIndex().questions))
  }
})
