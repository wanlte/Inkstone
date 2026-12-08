import { describe, expect, it } from 'vitest'
import {
  assembleContextNotes,
  buildContextQuery,
  rankContextCandidates,
  trimHistory
} from '../src/shared/ai-context'
import type { AiChatMessage } from '../src/shared/types'

describe('trimHistory', () => {
  it('超出上限时保留尾部', () => {
    const messages: AiChatMessage[] = Array.from({ length: 25 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `m${index}`
    }))
    const trimmed = trimHistory(messages, 20)
    expect(trimmed).toHaveLength(20)
    expect(trimmed[0].content).toBe('m5')
    expect(trimmed[19].content).toBe('m24')
  })

  it('未超上限时原样返回', () => {
    const messages: AiChatMessage[] = [{ role: 'user', content: 'hi' }]
    expect(trimHistory(messages, 20)).toBe(messages)
  })
})

describe('buildContextQuery', () => {
  it('合并标题与最新用户消息并截断', () => {
    const query = buildContextQuery({ title: 'TCP 拥塞控制', notePath: 'a.md' }, '慢启动为什么\n会结束？', 10)
    expect(query.length).toBeLessThanOrEqual(10)
    expect(query.startsWith('TCP')).toBe(true)
  })

  it('空输入返回空串', () => {
    expect(buildContextQuery(null, '   ')).toBe('')
  })
})

describe('rankContextCandidates', () => {
  it('current 优先，图谱邻居次之，scope 内搜索先于范围外，去重并过滤受管文件', () => {
    const result = rankContextCandidates({
      currentPath: '笔记/a.md',
      scopeDir: '笔记',
      searchHits: [
        { path: '其他/b.md', score: 9 },
        { path: '笔记/c.md', score: 3 },
        { path: '笔记/学习日志.md', score: 10 },
        { path: '笔记/c.md', score: 1 }
      ],
      neighborPaths: ['笔记/a.md', '笔记/n.md'],
      scopeFiles: ['笔记/a.md', '笔记/c.md', '笔记/n.md', '笔记/d.md'],
      foreignFiles: []
    })
    expect(result.map((candidate) => candidate.rel)).toEqual([
      '笔记/a.md',
      '笔记/n.md',
      '笔记/c.md',
      '其他/b.md',
      '笔记/d.md'
    ])
    expect(result[0].source).toBe('current')
    expect(result[1].source).toBe('graph')
    expect(result[3].source).toBe('foreign')
  })

  it('根目录范围下所有路径都算范围内', () => {
    const result = rankContextCandidates({
      currentPath: '',
      scopeDir: '',
      searchHits: [{ path: '任意/x.md', score: 1 }],
      neighborPaths: [],
      scopeFiles: [],
      foreignFiles: []
    })
    expect(result[0].source).toBe('search')
  })
})

describe('assembleContextNotes', () => {
  const loader = (map: Record<string, string>) => async (rel: string): Promise<string | null> => {
    return map[rel] ?? null
  }

  it('单篇超限时截断并标记', async () => {
    const notes = await assembleContextNotes(
      [{ rel: 'a.md', source: 'current' }],
      loader({ 'a.md': 'x'.repeat(20) }),
      10,
      10
    )
    expect(notes).toHaveLength(1)
    expect(notes[0].content.startsWith('x'.repeat(10))).toBe(true)
    expect(notes[0].content).toContain('…（已截断）')
  })

  it('总量预算用尽后停止', async () => {
    const notes = await assembleContextNotes(
      [
        { rel: 'a.md', source: 'current' },
        { rel: 'b.md', source: 'scope' },
        { rel: 'c.md', source: 'scope' }
      ],
      loader({ 'a.md': 'a'.repeat(8), 'b.md': 'b'.repeat(8), 'c.md': 'c'.repeat(8) }),
      10,
      6
    )
    expect(notes.map((note) => note.rel)).toEqual(['a.md', 'b.md'])
    expect(notes[1].content.startsWith('bb')).toBe(true)
    expect(notes[1].content).toContain('已截断')
  })

  it('读取失败的候选被跳过', async () => {
    const notes = await assembleContextNotes(
      [
        { rel: 'missing.md', source: 'current' },
        { rel: 'ok.md', source: 'scope' }
      ],
      loader({ 'ok.md': 'ok' }),
      100,
      10
    )
    expect(notes.map((note) => note.rel)).toEqual(['ok.md'])
  })

  it('空内容候选被跳过', async () => {
    const notes = await assembleContextNotes(
      [{ rel: 'empty.md', source: 'current' }],
      loader({ 'empty.md': '   \n  ' }),
      100,
      10
    )
    expect(notes).toHaveLength(0)
  })
})
