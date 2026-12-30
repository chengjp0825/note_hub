// 带查询参数的 JSON 由 Vite 加载，运行时仍需校验产物内容。
declare module '*/question-bank/index.json?question-bank-schema=2' {
  const index: import('./lib/question-bank-client').QuestionBankIndex
  export default index
}

declare module '*/question-bank/probes.json?question-bank-schema=2' {
  const probes: import('./lib/question-bank-client').InterviewProbes
  export default probes
}
