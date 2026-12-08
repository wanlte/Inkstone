import type { TitleEntry } from './types'

function isSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return true
  let index = 0
  for (const ch of haystack) {
    if (ch === needle[index]) index++
    if (index === needle.length) return true
  }
  return false
}

export function scoreTitle(entry: TitleEntry, query: string): number {
  const needle = query.trim().toLowerCase()
  if (!needle) return 0
  const name = entry.name.toLowerCase()
  const fullPath = entry.path.toLowerCase().replace(/\.md$/i, '')
  if (name.startsWith(needle)) return 100
  if (name.includes(needle)) return 80
  if (fullPath.includes(needle)) return 60
  if (isSubsequence(needle, name)) return 40
  if (isSubsequence(needle, fullPath)) return 20
  return -1
}

export function filterTitles(entries: TitleEntry[], query: string, limit = 50): TitleEntry[] {
  return entries
    .map((entry) => ({ entry, score: scoreTitle(entry, query) }))
    .filter((item) => item.score >= 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.entry.name.localeCompare(b.entry.name, 'zh-Hans-CN') ||
        a.entry.path.localeCompare(b.entry.path, 'zh-Hans-CN')
    )
    .slice(0, limit)
    .map((item) => item.entry)
}
