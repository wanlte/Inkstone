import { describe, expect, it } from 'vitest'
import {
  headingClass,
  paragraphBlockRange,
  shouldReveal
} from '../src/renderer/src/components/editor/live-preview-rules'

describe('shouldReveal', () => {
  it('光标落在节点内或边界时显示原文', () => {
    expect(shouldReveal(5, 5, 4, 8)).toBe(true)
    expect(shouldReveal(4, 4, 4, 8)).toBe(true)
    expect(shouldReveal(8, 8, 4, 8)).toBe(true)
  })

  it('选区与节点不相交时隐藏', () => {
    expect(shouldReveal(9, 12, 4, 8)).toBe(false)
    expect(shouldReveal(1, 3, 4, 8)).toBe(false)
  })
})

describe('headingClass', () => {
  it('识别 ATX 与 Setext 标题级别', () => {
    expect(headingClass('ATXHeading2')).toBe('cm-lp-h2')
    expect(headingClass('SetextHeading1')).toBe('cm-lp-h1')
  })

  it('非标题节点返回 null', () => {
    expect(headingClass('Paragraph')).toBeNull()
    expect(headingClass('ATXHeading7')).toBeNull()
  })
})

describe('paragraphBlockRange', () => {
  const lines = ['a', 'b', '', 'c', 'd']

  it('返回空行分隔的段落范围', () => {
    expect(paragraphBlockRange(lines, 1)).toEqual({ start: 0, end: 1 })
    expect(paragraphBlockRange(lines, 3)).toEqual({ start: 3, end: 4 })
  })

  it('空行只包含自身', () => {
    expect(paragraphBlockRange(lines, 2)).toEqual({ start: 2, end: 2 })
  })

  it('越界索引夹到有效范围', () => {
    expect(paragraphBlockRange(lines, 99)).toEqual({ start: 3, end: 4 })
    expect(paragraphBlockRange(lines, -1)).toEqual({ start: 0, end: 1 })
  })

  it('空数组返回 0,0', () => {
    expect(paragraphBlockRange([], 0)).toEqual({ start: 0, end: 0 })
  })
})
