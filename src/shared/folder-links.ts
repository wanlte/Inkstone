import { findUnlinkedOccurrence } from './link-mentions'
import { extractLinks, normalizeTarget } from './wikilink'

export interface FolderLinkEdge {
  from: string
  to: string
  reason: string
}

export interface FolderLinkEdit {
  to: string
  title: string
  target: string
  reason: string
}

export type FolderLinkKind = 'inline' | 'related'

export interface AppliedFolderLink {
  to: string
  kind: FolderLinkKind
}

export const MAX_FOLDER_LINK_FILES = 40
export const MAX_FOLDER_LINK_EDGES = 30

function baseName(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

export function relNoExt(rel: string): string {
  return rel.replace(/\.md$/i, '')
}

function linkKeySet(content: string): Set<string> {
  const keys = new Set<string>()
  for (const link of extractLinks(content)) {
    const normalized = normalizeTarget(link.target).toLowerCase()
    if (!normalized) continue
    keys.add(normalized)
    keys.add(normalized.slice(normalized.lastIndexOf('/') + 1))
  }
  return keys
}

/** 同名笔记跨目录时用完整相对路径，避免 wikilink 解析到另一篇 */
export function linkTargetFor(to: string, allPaths: string[]): string {
  const title = baseName(to).toLowerCase()
  const duplicates = allPaths.filter(
    (rel) => baseName(rel).toLowerCase() === title && rel !== to
  ).length
  return duplicates > 0 ? relNoExt(to) : baseName(to)
}

export function parseFolderLinkEdges(
  raw: string,
  validPaths: Set<string>,
  maxEdges = MAX_FOLDER_LINK_EDGES
): FolderLinkEdge[] {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    return []
  }

  const record = parsed as Record<string, unknown>
  const list = Array.isArray(record.links) ? record.links : []
  const seen = new Set<string>()
  const edges: FolderLinkEdge[] = []

  for (const item of list) {
    if (edges.length >= maxEdges) break
    if (typeof item !== 'object' || item === null) continue
    const itemRecord = item as Record<string, unknown>
    const from = typeof itemRecord.from === 'string' ? itemRecord.from.trim() : ''
    const to = typeof itemRecord.to === 'string' ? itemRecord.to.trim() : ''
    if (!from || !to || from === to) continue
    if (!validPaths.has(from) || !validPaths.has(to)) continue
    const key = `${from}\u0000${to}`
    if (seen.has(key)) continue
    seen.add(key)
    edges.push({
      from,
      to,
      reason: typeof itemRecord.reason === 'string' ? itemRecord.reason.trim() : ''
    })
  }

  return edges
}

function appendToRelatedSection(content: string, line: string): string {
  const heading = /^##[ \t]+相关笔记[ \t]*$/m
  const match = heading.exec(content)

  if (!match) {
    const trimmed = content.replace(/\s+$/, '')
    return `${trimmed}\n\n## 相关笔记\n\n${line}\n`
  }

  const insertAt = match.index + match[0].length
  const rest = content.slice(insertAt)
  const nextHeading = /^##[ \t]+/m.exec(rest)
  const sectionBody = nextHeading ? content.slice(insertAt, insertAt + nextHeading.index) : rest
  const anchor = insertAt + sectionBody.length

  if (nextHeading) {
    const before = content.slice(0, anchor).replace(/\s+$/, '')
    return `${before}\n\n${line}\n\n${content.slice(anchor)}`
  }

  const trimmed = content.replace(/\s+$/, '')
  return `${trimmed}\n\n${line}\n`
}

export function applyFolderLinkEdits(
  content: string,
  edits: FolderLinkEdit[]
): { content: string; applied: AppliedFolderLink[] } {
  let next = content
  const linked = linkKeySet(next)
  const applied: AppliedFolderLink[] = []

  for (const edit of edits) {
    const targetKey = normalizeTarget(edit.target).toLowerCase()
    const toKey = normalizeTarget(edit.to).toLowerCase()
    if (linked.has(targetKey) || linked.has(toKey)) continue

    const linkText = `[[${edit.target}]]`
    const index = findUnlinkedOccurrence(next, edit.title)
    if (index >= 0) {
      next = next.slice(0, index) + linkText + next.slice(index + edit.title.length)
      applied.push({ to: edit.to, kind: 'inline' })
    } else {
      const reason = edit.reason ? `：${edit.reason}` : ''
      next = appendToRelatedSection(next, `- ${linkText}${reason}`)
      applied.push({ to: edit.to, kind: 'related' })
    }
    linked.add(targetKey)
    linked.add(targetKey.slice(targetKey.lastIndexOf('/') + 1))
  }

  return { content: next, applied }
}
