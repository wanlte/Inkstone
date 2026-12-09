import { describe, expect, it } from 'vitest'
import { annotateSynthesis } from '../src/shared/synthesis'

const sources = ['欢迎.md', '笔记/链接示例.md']

describe('annotateSynthesis', () => {
  it('给缺少来源的段落补「（未引用）」，并收集有效引用', () => {
    const result = annotateSynthesis(
      [
        '# 综述',
        '',
        '链接用于把笔记连起来。[[笔记/链接示例]]',
        '',
        '这是我的补充观点。',
        '',
        '也可以引用标题形式。[[欢迎]]'
      ].join('\n'),
      sources
    )
    expect(result.content).toContain('这是我的补充观点。（未引用）')
    expect(result.citedSources).toEqual(['欢迎.md', '笔记/链接示例.md'])
    expect(result.uncitedParagraphs).toBe(1)
  })

  it('标题、代码块与无效引用不计入有来源段落', () => {
    const result = annotateSynthesis(
      ['## 小标题', '', '```ts', 'const x = 1', '```', '', '引用不存在的笔记 [[不存在]]'].join(
        '\n'
      ),
      sources
    )
    expect(result.content).toContain('const x = 1')
    expect(result.content).not.toContain('const x = 1（未引用）')
    expect(result.content).toContain('引用不存在的笔记 [[不存在]]（未引用）')
    expect(result.citedSources).toEqual([])
    expect(result.uncitedParagraphs).toBe(1)
  })

  it('已经带未引用标记时不重复追加', () => {
    const result = annotateSynthesis('AI 自己的补充（未引用）', sources)
    expect(result.content).toBe('AI 自己的补充（未引用）')
    expect(result.uncitedParagraphs).toBe(1)
  })

  it('列表块整体按一个段落处理', () => {
    const result = annotateSynthesis(
      ['- 要点一 [[欢迎]]', '- 要点二'].join('\n'),
      sources
    )
    expect(result.content).not.toContain('（未引用）')
    expect(result.citedSources).toEqual(['欢迎.md'])
  })
})
