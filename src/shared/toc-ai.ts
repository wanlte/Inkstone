/** AI 目录：JSON 解析 + sourceTitle 回填定位（纯函数，G8 确定性） */
import { buildTocTree, normalizeHeading, type AiTocItem, type TocNode, type TocTarget } from './toc-model'
import type { RawHeading } from './toc-parse'

const asString = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const asLevel = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(6, Math.max(1, Math.round(n))) : 1
}

export function parseAiTocItems(raw: string): AiTocItem[] {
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
  const items = Array.isArray(record.items) ? record.items : []
  return items
    .filter((it): it is Record<string, unknown> => Boolean(it) && typeof it === 'object')
    .map((it) => ({ title: asString(it.title), level: asLevel(it.level), sourceTitle: asString(it.sourceTitle) }))
    .filter((it) => it.title.length > 0 && it.sourceTitle.length > 0)
}

/** 回填规则：精确 sourceTitle → 归一化匹配 → none（置灰） */
export function resolveAiTargets(
  aiItems: readonly AiTocItem[],
  local: readonly RawHeading[]
): RawHeading[] {
  const noneTarget: TocTarget = { kind: 'none' }
  return aiItems.map((item) => {
    const exact = local.find((h) => h.title === item.sourceTitle)
    if (exact) return { title: item.title, level: item.level, target: exact.target }
    const key = normalizeHeading(item.sourceTitle)
    const loose = key ? local.find((h) => normalizeHeading(h.title) === key) : undefined
    if (loose) return { title: item.title, level: item.level, target: loose.target }
    return { title: item.title, level: item.level, target: noneTarget }
  })
}

export function aiItemsToToc(aiItems: readonly AiTocItem[], local: readonly RawHeading[]): TocNode[] {
  return buildTocTree(resolveAiTargets(aiItems, local), 'ai')
}
