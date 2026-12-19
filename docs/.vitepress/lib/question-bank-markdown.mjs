export function extractAnswerPoints(markdown) {
  const lines = markdown.trim().split(/\r?\n/)
  if (lines[0] !== '## 作答要点') return []

  const points = lines.slice(1)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim())

  while (points.length && /^(?:参考|参考资料)[：:]/.test(points.at(-1))) {
    points.pop()
  }

  return points
}
