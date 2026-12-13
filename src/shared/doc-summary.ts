/** A5：AI 摘要结构化输出解析与 Markdown 生成（纯函数） */
export interface AiSummary {
  conclusion: string
  points: string[]
  terms: Array<{ term: string; meaning: string }>
  questions: string[]
}

const asString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''
const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(asString).filter(Boolean) : []

export function parseAiSummary(raw: string): AiSummary {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('AI 返回内容不是有效 JSON，请重试')
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('AI 返回的 JSON 解析失败，请重试')
  }
  const record = (parsed ?? {}) as Record<string, unknown>
  const terms = Array.isArray(record.terms)
    ? record.terms
        .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
        .map((t) => ({ term: asString(t.term), meaning: asString(t.meaning) }))
        .filter((t) => t.term)
    : []
  return {
    conclusion: asString(record.conclusion),
    points: asStrings(record.points),
    terms,
    questions: asStrings(record.questions)
  }
}

export function summaryToMarkdown(summary: AiSummary): string {
  const lines: string[] = ['## 核心结论', summary.conclusion || '（AI 未给出结论）', '']
  lines.push('## 关键要点')
  for (const point of summary.points) lines.push(`- ${point}`)
  if (summary.points.length === 0) lines.push('- （无）')
  lines.push('', '## 术语表')
  if (summary.terms.length > 0) {
    lines.push('| 术语 | 含义 |', '| --- | --- |')
    for (const term of summary.terms) lines.push(`| ${term.term} | ${term.meaning} |`)
  } else {
    lines.push('（无）')
  }
  lines.push('', '## 待解决问题')
  for (const question of summary.questions) lines.push(`- ${question}`)
  if (summary.questions.length === 0) lines.push('- （无）')
  return lines.join('\n')
}

export function chunkText(text: string, maxChars: number): string[] {
  const size = Math.max(1, Math.floor(maxChars))
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks
}
