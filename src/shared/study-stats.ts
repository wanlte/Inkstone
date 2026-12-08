import type { LogEntry, LogQuizEntry } from './learning-log'
import { addDays } from './mistake-book'
import type { MistakeCard } from './mistake-book'
import type { LearningNode, LearningPath } from './types'

export function computeStreak(entries: LogEntry[], today: string): number {
  const dates = new Set(
    entries.map((e) => e.time.slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  )
  if (dates.size === 0) return 0
  let day = dates.has(today) ? today : addDays(today, -1)
  if (!dates.has(day)) return 0
  let streak = 0
  while (dates.has(day)) {
    streak++
    day = addDays(day, -1)
  }
  return streak
}

export function latestQuizByNode(entries: LogEntry[]): Map<string, LogQuizEntry> {
  const map = new Map<string, LogQuizEntry>()
  for (const entry of entries) {
    if ('total' in entry) map.set(entry.nodeTitle, entry)
  }
  return map
}

export interface WeaknessInfo {
  node: LearningNode
  stageName: string
  wrongCards: number
  lastQuizWrong: number
  lastQuizTotal: number
}

export function computeWeaknesses(
  path: LearningPath,
  entries: LogEntry[],
  cards: MistakeCard[]
): WeaknessInfo[] {
  const latest = latestQuizByNode(entries)
  const result: WeaknessInfo[] = []
  for (const stage of path.stages) {
    for (const node of stage.nodes) {
      const wrongCards = cards.filter((card) => card.meta.nodeTitle === node.title).length
      const last = latest.get(node.title)
      const lastQuizWrong = last?.wrong ?? 0
      if (wrongCards === 0 && lastQuizWrong === 0) continue
      result.push({
        node,
        stageName: stage.name,
        wrongCards,
        lastQuizWrong,
        lastQuizTotal: last?.total ?? 0
      })
    }
  }
  return result.sort((a, b) => b.wrongCards - a.wrongCards || b.lastQuizWrong - a.lastQuizWrong)
}
