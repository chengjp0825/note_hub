export const ORIGIN_LABELS: Readonly<Record<'interview' | 'foundation' | 'scenario', string>>
export type QuestionOrigin = keyof typeof ORIGIN_LABELS
export function questionOriginError(question: Record<string, unknown>): string | null
