import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { AiChatMessage, ChatSessionRecord } from '../../shared/types'

const MAX_SESSIONS = 50
const DIR_NAME = 'chat-sessions'

let userDataDir: string | null = null

export function initChatSessionService(dir: string): void {
  userDataDir = dir
}

function sessionsFile(root: string): string | null {
  if (!userDataDir) return null
  const key = createHash('sha1').update(path.resolve(root)).digest('hex').slice(0, 16)
  return path.join(userDataDir, DIR_NAME, `${key}.json`)
}

function isMessage(value: unknown): value is AiChatMessage {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    (record.role === 'user' || record.role === 'assistant') && typeof record.content === 'string'
  )
}

function isSession(value: unknown): value is ChatSessionRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    (record.scope === 'note' || record.scope === 'folder' || record.scope === 'vault') &&
    Array.isArray(record.messages) &&
    record.messages.every(isMessage) &&
    typeof record.createdAt === 'number' &&
    typeof record.updatedAt === 'number'
  )
}

export function loadChatSessions(root: string): ChatSessionRecord[] {
  const file = sessionsFile(root)
  if (!file) return []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { sessions?: unknown }
    const list = Array.isArray(parsed.sessions) ? parsed.sessions : []
    return list
      .filter(isSession)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_SESSIONS)
  } catch {
    return []
  }
}

export function saveChatSessions(root: string, sessions: ChatSessionRecord[]): void {
  const file = sessionsFile(root)
  if (!file) return
  const trimmed = [...sessions]
    .filter((session) => isSession(session) && session.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SESSIONS)
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ version: 1, sessions: trimmed }), 'utf8')
  } catch {
    // 历史写入失败不影响当前对话
  }
}