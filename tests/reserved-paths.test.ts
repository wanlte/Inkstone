import { describe, expect, it } from 'vitest'
import { RESERVED_DIRS, hasReservedSegment, isReservedRel } from '../src/shared/reserved-paths'

describe('reserved-paths', () => {
  it('保留目录清单固定', () => {
    expect([...RESERVED_DIRS]).toEqual(['.kb', '.archive', 'plugins'])
  })

  it('命中保留目录', () => {
    expect(isReservedRel('plugins')).toBe(true)
    expect(isReservedRel('plugins/demo/plugin.md')).toBe(true)
    expect(isReservedRel('.kb/vault.json')).toBe(true)
    expect(isReservedRel('.archive/a.md')).toBe(true)
    expect(isReservedRel('x/.archive/a.md')).toBe(true)
    expect(isReservedRel('plugins/.disabled/demo/plugin.md')).toBe(true)
  })

  it('兼容反斜杠、大小写与首部斜杠', () => {
    expect(isReservedRel('a\\plugins\\x.md')).toBe(true)
    expect(isReservedRel('/plugins/x.md')).toBe(true)
    expect(isReservedRel('Plugins/x.md')).toBe(true)
  })

  it('普通路径不命中', () => {
    expect(isReservedRel('')).toBe(false)
    expect(isReservedRel('欢迎.md')).toBe(false)
    expect(isReservedRel('模板/读书笔记.md')).toBe(false)
    expect(isReservedRel('a/plugins.md')).toBe(false)
    expect(hasReservedSegment('笔记/链接示例.md')).toBe(false)
  })

  it('hasReservedSegment 与 isReservedRel 行为一致', () => {
    expect(hasReservedSegment('plugins/x.md')).toBe(true)
    expect(hasReservedSegment('笔记/a.md')).toBe(false)
  })
})
