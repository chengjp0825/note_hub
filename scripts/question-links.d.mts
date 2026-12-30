type Question = { id: string, question: string }

export const questionLinkPatterns: string[]

export function buildQuestionLinks(
  entries: readonly { url: string, frontmatter: Record<string, unknown> }[],
  questions: readonly Question[]
): { id: string, title: string, url: string, questions: Question[] }[]

export function indexQuestionLinks(links: ReturnType<typeof buildQuestionLinks>): {
  articles: Record<string, { title: string, url: string, questionIds: string[] }>
  questions: Record<string, { question: string, articleIds: string[] }>
}

export function checkQuestionPractice(
  page: string, frontmatter: Record<string, unknown>, content: string, base: string
): void
