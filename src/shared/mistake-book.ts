import { collapseLine } from './learning-log'
import type { QuizQuestion, QuizVerdict } from './types'

export const MISTAKE_MARKER = '<!-- ai-mistake-book -->'
export const REVIEW_INTERVALS = [1, 3, 7, 14]

export interface ReviewMeta {
  id: string
  level: number
  due: string
  nodeTitle?: string
  notePath?: string
}

export interface MistakeCard {
  meta: ReviewMeta
  question: string
  referenceAnswer: string
  userAnswer: string
  feedback: string
  verdict: QuizVerdict
  created: string
}

export function cardId(question: string, notePath: string): string {
  const input = `${question.trim()}\u0000${notePath}`
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `m${hash.toString(16).padStart(8, '0')}`
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, (m ?? 1) - 1, d ?? 1)
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

export function intervalForLevel(level: number): number {
  const index = Math.min(Math.max(Math.trunc(level), 0), REVIEW_INTERVALS.length - 1)
  return REVIEW_INTERVALS[index]
}

export function nextReview(
  prevLevel: number,
  verdict: QuizVerdict,
  today: string
): { level: number; due: string } {
  if (verdict === 'correct') {
    const level = Math.min(Math.max(Math.trunc(prevLevel), 0) + 1, REVIEW_INTERVALS.length - 1)
    return { level, due: addDays(today, intervalForLevel(level)) }
  }
  return { level: 0, due: addDays(today, 1) }
}

export function serializeMistakeBook(scopeLabel: string, cards: MistakeCard[]): string {
  const lines = [MISTAKE_MARKER, `# 错题本：${scopeLabel || '根目录'}`]
  for (const card of cards) {
    lines.push('', `## ${collapseLine(card.question, 100)}`)
    lines.push(`<!-- review ${JSON.stringify(card.meta)} -->`)
    lines.push(`- 参考答案：${collapseLine(card.referenceAnswer, 600)}`)
    lines.push(`- 你的答案：${collapseLine(card.userAnswer, 600)}`)
    lines.push(`- 反馈：${collapseLine(card.feedback, 400)}（${card.created}，${card.verdict}）`)
  }
  return `${lines.join('\n')}\n`
}

function parseMeta(jsonText: string): ReviewMeta | null {
  try {
    const raw = JSON.parse(jsonText) as Record<string, unknown>
    if (typeof raw.id !== 'string' || !raw.id) return null
    if (typeof raw.due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.due)) return null
    return {
      id: raw.id,
      level:
        typeof raw.level === 'number' && Number.isFinite(raw.level)
          ? Math.max(0, Math.trunc(raw.level))
          : 0,
      due: raw.due,
      ...(typeof raw.nodeTitle === 'string' && raw.nodeTitle ? { nodeTitle: raw.nodeTitle } : {}),
      ...(typeof raw.notePath === 'string' && raw.notePath ? { notePath: raw.notePath } : {})
    }
  } catch {
    return null
  }
}

function lineValue(lines: string[], prefix: string): string {
  const line = lines.find((item) => item.trim().startsWith(prefix))
  return line ? line.trim().slice(prefix.length).trim() : ''
}

export function parseMistakeBook(text: string): MistakeCard[] | null {
  if (!text.trimStart().startsWith(MISTAKE_MARKER)) return null

  const cards: MistakeCard[] = []
  const blocks = text.split(/^## /m).slice(1)

  for (const block of blocks) {
    const lines = block.split(/\r?\n/)
    const question = (lines[0] ?? '').trim()
    if (!question) continue

    const metaLine = lines.find((line) => line.trim().startsWith('<!-- review '))
    if (!metaLine) continue
    const trimmed = metaLine.trim()
    const jsonText = trimmed.slice('<!-- review '.length, trimmed.lastIndexOf('-->')).trim()
    const meta = parseMeta(jsonText)
    if (!meta) continue

    const feedbackRaw = lineValue(lines, '- 反馈：')
    const tail = /（(\d{4}-\d{2}-\d{2})，(correct|partial|wrong)）\s*$/.exec(feedbackRaw)
    cards.push({
      meta,
      question,
      referenceAnswer: lineValue(lines, '- 参考答案：'),
      userAnswer: lineValue(lines, '- 你的答案：'),
      feedback: tail ? feedbackRaw.slice(0, tail.index).trim() : feedbackRaw,
      verdict: (tail ? tail[2] : 'wrong') as QuizVerdict,
      created: tail ? tail[1] : ''
    })
  }

  return cards
}

export function upsertMistakeCards(
  existing: string | null,
  incoming: MistakeCard[],
  scopeLabel: string
): string {
  const merged = new Map<string, MistakeCard>()
  if (existing) {
    const parsed = parseMistakeBook(existing)
    if (parsed === null) {
      throw new Error('「错题本.md」已被修改为非本应用格式，已停止写入')
    }
    for (const card of parsed) merged.set(card.meta.id, card)
  }
  for (const card of incoming) merged.set(card.meta.id, card)
  return serializeMistakeBook(scopeLabel, [...merged.values()])
}

export function dueCards(cards: MistakeCard[], today: string): MistakeCard[] {
  return cards.filter((card) => card.meta.due <= today)
}

export function buildMixedQuestions(
  cards: MistakeCard[],
  today: string,
  limit = 5
): QuizQuestion[] {
  const ordered = [...cards].sort((a, b) => {
    const aDue = a.meta.due <= today ? 0 : 1
    const bDue = b.meta.due <= today ? 0 : 1
    return aDue - bDue || a.meta.due.localeCompare(b.meta.due)
  })
  return ordered.slice(0, limit).map((card) => ({
    id: card.meta.id,
    question: card.question,
    referenceAnswer: card.referenceAnswer,
    ...(card.meta.notePath ? { notePath: card.meta.notePath } : {})
  }))
}
