import { isManagedFile } from './app-files'
import { isMarkdownFile, isSupportedFile } from './file-kind'
import { hasReservedSegment } from './reserved-paths'
import type { AiFileOpSuggestion } from './types'

export const MAX_FILE_OPS = 8

export interface FileOpsPlanContext {
  scopeDir: string
  existingPaths: Set<string>
  dirs: Set<string>
  fullTextPaths: Set<string>
}

export interface ParsedFileOps {
  reply: string
  operations: AiFileOpSuggestion[]
  rejected: number
}

function normalizeScopeDir(scopeDir: string): string {
  return scopeDir.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
}

export function inFileOpsScope(rel: string, scopeDir: string): boolean {
  const scope = normalizeScopeDir(scopeDir)
  return scope === '' || rel.startsWith(`${scope}/`)
}

export function normalizeFileOpPath(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim().replace(/\\/g, '/')
  if (!raw || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return null
  if (raw.includes('\0') || /[:*?"<>|]/.test(raw)) return null
  const segments = raw.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) return null
  if (raw.length <= 3 || !isSupportedFile(raw)) return null
  if (isManagedFile(raw)) return null
  if (hasReservedSegment(raw)) return null
  return raw
}

function parentOf(rel: string): string {
  return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
}

function ensureTrailingNewline(content: string): string {
  return `${content.replace(/\s+$/, '')}\n`
}

function parseOperation(
  item: unknown,
  context: FileOpsPlanContext,
  scopeDir: string,
  touched: Set<string>
): AiFileOpSuggestion | null {
  if (typeof item !== 'object' || item === null) return null
  const record = item as Record<string, unknown>
  const reason = typeof record.reason === 'string' ? record.reason.trim() : ''
  const kind = record.op

  if (kind === 'create' || kind === 'update' || kind === 'append') {
    const path = normalizeFileOpPath(record.path)
    if (!path || !inFileOpsScope(path, scopeDir) || touched.has(path)) return null
    const rawContent = typeof record.content === 'string' ? record.content : ''
    if (!rawContent.trim()) return null

    if (kind === 'create') {
      if (context.existingPaths.has(path) || !context.dirs.has(parentOf(path))) return null
    } else if (!context.existingPaths.has(path)) {
      return null
    } else if (kind === 'update' && !context.fullTextPaths.has(path)) {
      return null
    }

    touched.add(path)
    return { kind, path, content: ensureTrailingNewline(rawContent), reason }
  }

  if (kind === 'move') {
    const from = normalizeFileOpPath(record.path)
    const to = normalizeFileOpPath(record.to)
    if (!from || !to || from === to) return null
    if (isMarkdownFile(from) !== isMarkdownFile(to)) return null
    if (!inFileOpsScope(from, scopeDir) || !inFileOpsScope(to, scopeDir)) return null
    if (!context.existingPaths.has(from) || context.existingPaths.has(to)) return null
    if (!context.dirs.has(parentOf(to))) return null
    if (touched.has(from) || touched.has(to)) return null
    touched.add(from)
    touched.add(to)
    return { kind: 'move', path: from, to, reason }
  }

  return null
}

export function parseFileOpsPayload(
  raw: string,
  context: FileOpsPlanContext,
  maxOps = MAX_FILE_OPS
): ParsedFileOps {
  const text = typeof raw === 'string' ? raw.trim() : ''
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return { reply: '', operations: [], rejected: 0 }

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    return { reply: '', operations: [], rejected: 0 }
  }

  const record = parsed as Record<string, unknown>
  const reply = typeof record.reply === 'string' ? record.reply.trim() : ''
  const list = Array.isArray(record.operations) ? record.operations : []
  const scopeDir = normalizeScopeDir(context.scopeDir)
  const touched = new Set<string>()
  const operations: AiFileOpSuggestion[] = []
  let rejected = 0

  for (const item of list) {
    if (operations.length >= maxOps) {
      rejected++
      continue
    }
    const operation = parseOperation(item, context, scopeDir, touched)
    if (operation) operations.push(operation)
    else rejected++
  }

  return { reply, operations, rejected }
}

export function applyAppend(content: string, addition: string): string {
  const base = content.replace(/\s+$/, '')
  const extra = addition.trim()
  if (!extra) return content
  return base ? `${base}\n\n${extra}\n` : `${extra}\n`
}

function splitLines(text: string): string[] {
  const lines = text.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

export function summarizeContentChange(before: string, after: string): string {
  if (before === after) return '没有内容变化'
  const beforeLines = splitLines(before)
  const afterLines = splitLines(after)

  let start = 0
  while (
    start < beforeLines.length &&
    start < afterLines.length &&
    beforeLines[start] === afterLines[start]
  ) {
    start++
  }

  let endBefore = beforeLines.length - 1
  let endAfter = afterLines.length - 1
  while (
    endBefore >= start &&
    endAfter >= start &&
    beforeLines[endBefore] === afterLines[endAfter]
  ) {
    endBefore--
    endAfter--
  }

  const removed = endBefore - start + 1
  const added = endAfter - start + 1
  if (removed === 0) return `新增 ${added} 行`
  if (added === 0) return `删除 ${removed} 行`
  return `新增 ${added} 行，删除 ${removed} 行`
}

export function opKey(op: AiFileOpSuggestion): string {
  return `${op.kind}\u0000${op.path}\u0000${op.to ?? ''}`
}
