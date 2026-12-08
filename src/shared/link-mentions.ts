import type { TitleEntry } from './types'
import { extractLinks, maskCodeRegions, normalizeTarget } from './wikilink'

export interface MentionSuggestion {
  title: string
  path: string
  index: number
  snippet: string
}

const MAX_PER_TITLE = 3
const MAX_TOTAL = 20
const MIN_TITLE_LENGTH = 2
const SNIPPET_PAD = 20

function isAsciiWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch)
}

/** 把代码与 wikilink 区间替换为等长空格，保持偏移不变 */
function maskLinkRegions(content: string): string {
  const chars = maskCodeRegions(content).split('')
  for (const link of extractLinks(content)) {
    for (let i = link.start; i < link.end && i < chars.length; i++) chars[i] = ' '
  }
  return chars.join('')
}

function boundaryOk(text: string, index: number, term: string): boolean {
  if (isAsciiWordChar(term[0]) && isAsciiWordChar(text[index - 1])) return false
  if (isAsciiWordChar(term[term.length - 1]) && isAsciiWordChar(text[index + term.length])) {
    return false
  }
  return true
}

function makeSnippet(content: string, index: number, length: number): string {
  const start = Math.max(0, index - SNIPPET_PAD)
  const end = Math.min(content.length, index + length + SNIPPET_PAD)
  const body = content.slice(start, end).replace(/\s+/g, ' ').trim()
  return `${start > 0 ? '…' : ''}${body}${end < content.length ? '…' : ''}`
}

function linkedNameSet(content: string): Set<string> {
  const names = new Set<string>()
  for (const link of extractLinks(content)) {
    const normalized = normalizeTarget(link.target).toLowerCase()
    names.add(normalized)
    const base = normalized.slice(normalized.lastIndexOf('/') + 1)
    names.add(base)
  }
  return names
}

/** 找出正文里出现、但还没加 [[ ]] 的其他笔记标题 */
export function findUnlinkedMentions(
  content: string,
  titles: TitleEntry[],
  selfRel: string
): MentionSuggestion[] {
  if (!content) return []
  const masked = maskLinkRegions(content)
  const maskedLower = masked.toLowerCase()
  const linked = linkedNameSet(content)
  const seenNames = new Set<string>()
  const results: MentionSuggestion[] = []

  for (const entry of titles) {
    if (entry.path === selfRel) continue
    const name = entry.name.trim()
    if (name.length < MIN_TITLE_LENGTH) continue
    const lower = name.toLowerCase()
    if (seenNames.has(lower) || linked.has(lower)) continue
    seenNames.add(lower)

    let from = 0
    let count = 0
    while (count < MAX_PER_TITLE) {
      const index = maskedLower.indexOf(lower, from)
      if (index < 0) break
      from = index + lower.length
      if (!boundaryOk(content, index, name)) continue
      results.push({
        title: name,
        path: entry.path,
        index,
        snippet: makeSnippet(content, index, name.length)
      })
      count++
    }
  }

  return results.sort((a, b) => a.index - b.index).slice(0, MAX_TOTAL)
}

/** 按当前内容重新定位首个未链接的出现（插入时防偏移过期） */
export function findUnlinkedOccurrence(content: string, term: string): number {
  if (!content || !term) return -1
  const maskedLower = maskLinkRegions(content).toLowerCase()
  const lower = term.toLowerCase()
  let from = 0
  while (from <= maskedLower.length) {
    const index = maskedLower.indexOf(lower, from)
    if (index < 0) return -1
    if (boundaryOk(content, index, term)) return index
    from = index + lower.length
  }
  return -1
}
