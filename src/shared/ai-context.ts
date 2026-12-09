import { isManagedFile } from './app-files'
import type { AiChatMessage, AiCoachNode } from './types'

export const HISTORY_LIMIT = 20

export type ContextSource = 'pinned' | 'current' | 'graph' | 'search' | 'scope' | 'foreign'

export interface ContextCandidate {
  rel: string
  source: ContextSource
}

export interface RankInput {
  currentPath: string
  scopeDir: string
  searchHits: Array<{ path: string; score: number }>
  neighborPaths: string[]
  scopeFiles: string[]
  foreignFiles: string[]
  pinnedPaths?: string[]
}

export function trimHistory(messages: AiChatMessage[], limit = HISTORY_LIMIT): AiChatMessage[] {
  return messages.length <= limit ? messages : messages.slice(messages.length - limit)
}

export function buildContextQuery(
  node: AiCoachNode | null,
  latestUser: string,
  maxChars = 160
): string {
  const title = node?.title.trim() ?? ''
  const user = latestUser.replace(/\s+/g, ' ').trim()
  const raw = [title, user].filter((part) => part.length > 0).join('\n')
  return raw.length <= maxChars ? raw : raw.slice(0, maxChars)
}

function inScope(rel: string, scopeDir: string): boolean {
  return scopeDir === '' || rel.startsWith(`${scopeDir}/`)
}

export function rankContextCandidates(input: RankInput): ContextCandidate[] {
  const seen = new Set<string>()
  const result: ContextCandidate[] = []
  const push = (rel: string, source: ContextSource): void => {
    if (!rel || seen.has(rel) || isManagedFile(rel)) return
    seen.add(rel)
    result.push({ rel, source })
  }

  push(input.currentPath, 'current')
  for (const rel of input.pinnedPaths ?? []) push(rel, 'pinned')
  for (const rel of input.neighborPaths) push(rel, 'graph')

  const hits = [...input.searchHits].sort((a, b) => b.score - a.score)
  for (const hit of hits) {
    if (inScope(hit.path, input.scopeDir)) push(hit.path, 'search')
  }
  for (const hit of hits) {
    if (!inScope(hit.path, input.scopeDir)) push(hit.path, 'foreign')
  }

  for (const rel of input.scopeFiles) push(rel, 'scope')
  for (const rel of input.foreignFiles) push(rel, 'foreign')
  return result
}

export function nextNoteBudget(remainingChars: number, perNoteChars = 3000): number {
  if (remainingChars <= 0) return 0
  return Math.min(perNoteChars, remainingChars)
}

export async function assembleContextNotes(
  candidates: ContextCandidate[],
  load: (rel: string) => Promise<string | null>,
  totalChars = 30000,
  perNoteChars = 3000
): Promise<Array<{ rel: string; content: string }>> {
  const notes: Array<{ rel: string; content: string }> = []
  let remaining = totalChars

  for (const candidate of candidates) {
    if (remaining <= 0) break
    const cap = nextNoteBudget(remaining, perNoteChars)
    const content = await load(candidate.rel)
    if (content === null) continue
    const clipped = content.slice(0, cap)
    if (!clipped.trim()) continue
    remaining -= clipped.length
    notes.push({
      rel: candidate.rel,
      content: clipped.length < content.length ? `${clipped}\n…（已截断）` : clipped
    })
  }

  return notes
}

export function formatContextNotes(notes: Array<{ rel: string; content: string }>): string {
  if (notes.length === 0) return '（该范围内没有可读笔记）'
  return notes.map((note) => `=== 笔记：${note.rel} ===\n${note.content}`).join('\n\n')
}
