type Question = { id: string, question: string }

export function buildQuestionLinks(
  entries: readonly { url: string, frontmatter: Record<string, unknown> }[],
  questions: readonly Question[]
): { id: string, title: string, url: string, questions: Question[] }[]
