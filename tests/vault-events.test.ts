import { describe, expect, it } from 'vitest'
import {
  EVENT_INPUT_LIMIT,
  EVENT_OUTPUT_LIMIT,
  filterEventsBySource,
  normalizeEvent,
  parseEventLine,
  serializeEvent,
  type VaultEvent
} from '../src/shared/vault-events'

const USAGE = {
  promptTokens: 10,
  completionTokens: 20,
  cacheHitTokens: 0,
  cacheMissTokens: 10,
  costUsd: 0.001
}

function event(overrides: Partial<VaultEvent> = {}): VaultEvent {
  return normalizeEvent({
    at: '2026-12-09T10:00:00.000Z',
    type: 'chat',
    input: '问题',
    output: '回答',
    sources: ['a.md'],
    ...overrides
  })
}

describe('serializeEvent / parseEventLine', () => {
  it('序列化后可解析回来', () => {
    const original = event({ usage: USAGE, plugin: 'qa' })
    expect(parseEventLine(serializeEvent(original))).toEqual(original)
  })

  it('坏行返回 null', () => {
    expect(parseEventLine('')).toBeNull()
    expect(parseEventLine('不是 JSON')).toBeNull()
    expect(parseEventLine('{"type":"chat"}')).toBeNull()
    expect(parseEventLine(JSON.stringify({ at: 'x', type: '未知', input: '', output: '', sources: [] }))).toBeNull()
  })

  it('解析时同样按上限截断', () => {
    const long = 'x'.repeat(9000)
    const line = JSON.stringify({
      at: '2026-12-09T10:00:00.000Z',
      type: 'plugin',
      input: long,
      output: long,
      sources: []
    })
    const parsed = parseEventLine(line)
    expect(parsed?.input).toHaveLength(EVENT_INPUT_LIMIT)
    expect(parsed?.output).toHaveLength(EVENT_OUTPUT_LIMIT)
  })
})

describe('normalizeEvent', () => {
  it('超长输入输出按上限截断', () => {
    const long = 'x'.repeat(9000)
    const normalized = event({ type: 'plugin', input: long, output: long })
    expect(normalized.input).toHaveLength(EVENT_INPUT_LIMIT)
    expect(normalized.output).toHaveLength(EVENT_OUTPUT_LIMIT)
  })

  it('来源去重且忽略空值', () => {
    const normalized = event({ sources: ['a.md', 'a.md', ' ', 'b.md'] })
    expect(normalized.sources).toEqual(['a.md', 'b.md'])
  })
})

describe('filterEventsBySource', () => {
  it('按来源笔记过滤', () => {
    const a = event({ at: '1', sources: ['a.md'] })
    const b = event({ at: '2', type: 'reuse', output: 'b.md', sources: ['b.md', 'a.md'] })
    expect(filterEventsBySource([a, b], 'a.md')).toEqual([a, b])
    expect(filterEventsBySource([a, b], 'c.md')).toEqual([])
  })
})
