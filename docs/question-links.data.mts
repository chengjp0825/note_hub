import { createContentLoader } from 'vitepress'
import { readQuestionBankIndex } from './.vitepress/lib/question-bank-config-data.mjs'
import { buildQuestionLinks } from '../scripts/question-links.mjs'

export declare const data: ReturnType<typeof buildQuestionLinks>

const indexPath = '.vitepress/generated/question-bank/index.json'

// 题库索引只在构建端读取，文章端只接收试点题干与链接。
export default createContentLoader(['protocols/hardware/*.md', indexPath], {
  transform(entries) {
    return buildQuestionLinks(entries, readQuestionBankIndex().questions)
  }
})
