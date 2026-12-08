import type { AiChatMessage, QuizVerdict } from './types'

export const LOG_MARKER = '<!-- ai-learning-log -->'

export interface LogChatEntry {
  time: string
  nodeTitle: string
  question: string
  answer: string
}

export interface LogQuizLine {
  question: string
  verdict: QuizVerdict
}

export interface LogQuizEntry {
  time: string
  nodeTitle: string
  total: number
  correct: number
  partial: number
  wrong: number
  lines: LogQuizLine[]
}

export type LogEntry = LogChatEntry | LogQuizEntry

export function collapseLine(text: string, maxLen: number): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length <= maxLen ? collapsed : `${collapsed.slice(0, maxLen)}…`
}

export function formatTimestamp(date = new Date()): string {
  const y = date.getFullYear()
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  const hh = `${date.getHours()}`.padStart(2, '0')
  const mm = `${date.getMinutes()}`.padStart(2, '0')
  return `${y}-${m}-${d} ${hh}:${mm}`
}

export function serializeLogChat(entry: LogChatEntry): string {
  return [
    `## ${entry.time} ｜ 节点：${collapseLine(entry.nodeTitle || '自由学习', 60)}`,
    `**问**：${collapseLine(entry.question, 600)}`,
    `**答**：${collapseLine(entry.answer, 1200)}`
  ].join('\n')
}

export function serializeLogQuiz(entry: LogQuizEntry): string {
  const head =
    entry.partial > 0
      ? `得分 ${entry.correct}/${entry.total}（部分对 ${entry.partial}）`
      : `得分 ${entry.correct}/${entry.total}`
  const lines = [`## ${entry.time} ｜ 检验：${collapseLine(entry.nodeTitle, 60)} ｜ ${head}`]
  for (const line of entry.lines) {
    const mark = line.verdict === 'correct' ? '[x]' : line.verdict === 'partial' ? '[~]' : '[ ]'
    lines.push(`- ${mark} ${collapseLine(line.question, 120)}（${line.verdict}）`)
  }
  return lines.join('\n')
}

export function appendToLog(existing: string | null, blocks: string[], scopeLabel: string): string {
  const header = `${LOG_MARKER}\n# 学习日志：${scopeLabel || '根目录'}`
  if (existing !== null && existing.trim()) {
    if (!existing.trimStart().startsWith(LOG_MARKER)) {
      throw new Error('「学习日志.md」已被修改为非本应用格式，已停止写入')
    }
    return `${existing.trimEnd()}\n\n${blocks.join('\n\n')}\n`
  }
  return `${header}\n\n${blocks.join('\n\n')}\n`
}

function lineValue(lines: string[], prefix: string): string {
  const line = lines.find((item) => item.trim().startsWith(prefix))
  return line ? line.trim().slice(prefix.length).trim() : ''
}

export function pairChatTurns(
  messages: AiChatMessage[]
): Array<{ question: string; answer: string }> {
  const turns: Array<{ question: string; answer: string }> = []
  let pending = ''
  for (const message of messages) {
    if (message.role === 'user') {
      pending = message.content.trim()
    } else if (pending && message.content.trim()) {
      turns.push({ question: pending, answer: message.content })
      pending = ''
    }
  }
  return turns
}

export function parseLog(text: string): LogEntry[] | null {
  if (!text.trimStart().startsWith(LOG_MARKER)) return null

  const entries: LogEntry[] = []
  const blocks = text.split(/^## /m).slice(1)

  for (const block of blocks) {
    const lines = block.split(/\r?\n/)
    const header = (lines[0] ?? '').trim()

    const quizMatch = /^(.+?) ｜ 检验：(.+?) ｜ 得分 (\d+)\/(\d+)(?:（部分对 (\d+)）)?$/.exec(header)
    if (quizMatch) {
      const quizLines: LogQuizLine[] = []
      for (const line of lines) {
        const match = /^- \[(x|~| )\] (.+)（(correct|partial|wrong)）$/.exec(line.trim())
        if (match) quizLines.push({ question: match[2], verdict: match[3] as QuizVerdict })
      }
      entries.push({
        time: quizMatch[1],
        nodeTitle: quizMatch[2],
        correct: Number(quizMatch[3]),
        total: Number(quizMatch[4]),
        partial: quizMatch[5] ? Number(quizMatch[5]) : 0,
        wrong: quizLines.filter((line) => line.verdict === 'wrong').length,
        lines: quizLines
      })
      continue
    }

    const chatMatch = /^(.+?) ｜ 节点：(.+)$/.exec(header)
    if (chatMatch) {
      entries.push({
        time: chatMatch[1],
        nodeTitle: chatMatch[2],
        question: lineValue(lines, '**问**：'),
        answer: lineValue(lines, '**答**：')
      })
    }
  }

  return entries
}
