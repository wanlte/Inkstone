import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  initChatSessionService,
  loadChatSessions,
  saveChatSessions
} from '../src/main/services/chat-session-service'
import type { ChatSessionRecord } from '../src/shared/types'

const dir = mkdtempSync(path.join(tmpdir(), 'lkb-chat-sessions-'))

function session(id: string, updatedAt: number, messages = 1): ChatSessionRecord {
  return {
    id,
    title: `会话 ${id}`,
    scope: 'folder',
    messages: Array.from({ length: messages }, (_, i) => ({
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `消息 ${i}`
    })),
    createdAt: updatedAt - 1000,
    updatedAt
  }
}

beforeAll(() => initChatSessionService(dir))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('chat-session-service', () => {
  it('保存后按更新时间倒序读回', () => {
    saveChatSessions('F:/vault-a', [session('a', 100), session('b', 300), session('c', 200)])
    const loaded = loadChatSessions('F:/vault-a')
    expect(loaded.map((s) => s.id)).toEqual(['b', 'c', 'a'])
    expect(loaded[0].messages[0].content).toBe('消息 0')
  })

  it('空会话不落盘，删除后即消失', () => {
    saveChatSessions('F:/vault-b', [session('x', 100), { ...session('empty', 200), messages: [] }])
    expect(loadChatSessions('F:/vault-b').map((s) => s.id)).toEqual(['x'])
    saveChatSessions('F:/vault-b', [])
    expect(loadChatSessions('F:/vault-b')).toEqual([])
  })

  it('不同知识库互相隔离，未保存的库返回空', () => {
    saveChatSessions('F:/vault-c', [session('only-c', 100)])
    expect(loadChatSessions('F:/vault-d')).toEqual([])
    expect(loadChatSessions('F:/vault-c').map((s) => s.id)).toEqual(['only-c'])
  })

  it('最多保留 50 个会话，丢弃最旧的', () => {
    const many = Array.from({ length: 60 }, (_, i) => session(`s${i}`, i))
    saveChatSessions('F:/vault-e', many)
    const loaded = loadChatSessions('F:/vault-e')
    expect(loaded).toHaveLength(50)
    expect(loaded[0].id).toBe('s59')
    expect(loaded.some((s) => s.id === 's0')).toBe(false)
  })

  it('损坏文件与非法记录被安全过滤', () => {
    saveChatSessions('F:/vault-f', [
      session('ok', 100),
      { id: 'bad', title: 'x', scope: 'other', messages: [], createdAt: 1, updatedAt: 2 } as unknown as ChatSessionRecord
    ])
    expect(loadChatSessions('F:/vault-f').map((s) => s.id)).toEqual(['ok'])
    expect(loadChatSessions('F:/not-exist')).toEqual([])
  })
})