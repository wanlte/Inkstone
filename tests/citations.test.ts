import { describe, expect, it } from 'vitest'
import { summarizeCitations } from '../src/shared/citations'

describe('summarizeCitations', () => {
  it('按固定来源去重统计引用与未引用', () => {
    const result = summarizeCitations(
      '第一段 [[笔记/链接示例]]。\n\n第二段 [[欢迎|首页]]。\n\n第三段没有来源。',
      ['笔记/链接示例.md', '欢迎.md', '笔记/另一个.md']
    )
    expect(result.summary).toEqual({ cited: 2, total: 3, uncited: 1 })
    expect(result.citedPaths).toEqual(['笔记/链接示例.md', '欢迎.md'])
    expect(result.uncitedPaths).toEqual(['笔记/另一个.md'])
  })

  it('同一来源只计一次，忽略代码块里的链接', () => {
    const result = summarizeCitations(
      '正文 [[a]] 和 [[a]]。\n\n```\n[[b]]\n```',
      ['a.md', 'b.md']
    )
    expect(result.summary).toEqual({ cited: 1, total: 2, uncited: 1 })
  })

  it('没有固定来源时返回全零', () => {
    expect(summarizeCitations('[[a]]', []).summary).toEqual({
      cited: 0,
      total: 0,
      uncited: 0
    })
  })
})
