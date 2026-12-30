export function computeContentVersion(index: object, shards: object[], hash: {
  update(data: string): unknown
  digest(encoding: 'hex'): string
}): string
export function requireContentVersion(payload: unknown, expected?: string): string
export function fetchQuestionDetail(url: string, index: unknown, request?: typeof fetch): Promise<unknown>
