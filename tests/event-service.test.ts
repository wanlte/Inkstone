import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VaultEvent } from '../src/shared/vault-events'
import { appendEvent, queryEvents } from '../src/main/services/event-service'

let workDir = ''
let vault = ''

function event(
  type: VaultEvent['type'],
  input: string,
  output: string,
  sources: string[]
): VaultEvent {
  return { at: new Date().toISOString(), type, input, output, sources }
}

function eventsPath(): string {
  return path.join(vault, '.kb', 'events.jsonl')
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-events-'))
  vault = path.join(workDir, 'vault')
  mkdirSync(vault, { recursive: true })
})

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true })
})

describe('appendEvent', () => {
  it('自动创建 .kb 并逐行追加 JSON', async () => {
    expect(await appendEvent(vault, event('chat', '问题', '回答', ['a.md']))).toBe(true)
    expect(await appendEvent(vault, event('import', '来源路径', '笔记名', ['b.md']))).toBe(true)

    const lines = readFileSync(eventsPath(), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]).type).toBe('chat')
    expect(JSON.parse(lines[1]).type).toBe('import')
  })

  it('写入失败返回 false 不抛异常', async () => {
    const fileAsRoot = path.join(workDir, 'file.txt')
    writeFileSync(fileAsRoot, 'x', 'utf8')
    expect(await appendEvent(fileAsRoot, event('chat', 'a', 'b', []))).toBe(false)
  })
})

describe('queryEvents', () => {
  it('新的在前，limit 生效', async () => {
    await appendEvent(vault, event('chat', '第一条', '回答一', []))
    await appendEvent(vault, event('reuse', '复用一', '回答二', []))
    await appendEvent(vault, event('chat', '第三条', '回答三', []))

    const all = await queryEvents(vault)
    expect(all.map((item) => item.input)).toEqual(['第三条', '复用一', '第一条'])

    const limited = await queryEvents(vault, { limit: 1 })
    expect(limited).toHaveLength(1)
    expect(limited[0].input).toBe('第三条')
  })

  it('按来源过滤', async () => {
    await appendEvent(vault, event('chat', 'a', 'b', ['笔记/x.md']))
    await appendEvent(vault, event('chat', 'c', 'd', ['笔记/y.md', '笔记/x.md']))
    await appendEvent(vault, event('import', 'e', 'f', []))

    const hits = await queryEvents(vault, { source: '笔记/x.md' })
    expect(hits.map((item) => item.input)).toEqual(['c', 'a'])
    expect(await queryEvents(vault, { source: '不存在.md' })).toEqual([])
  })

  it('坏行跳过，缺失文件返回空数组', async () => {
    expect(await queryEvents(vault)).toEqual([])
    await appendEvent(vault, event('chat', '正常', '回答', []))
    writeFileSync(eventsPath(), `bad json\n${readFileSync(eventsPath(), 'utf8')}`, 'utf8')
    const items = await queryEvents(vault)
    expect(items).toHaveLength(1)
    expect(items[0].input).toBe('正常')
  })
})
