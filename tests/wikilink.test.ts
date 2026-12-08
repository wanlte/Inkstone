import { describe, expect, it } from 'vitest'
import { extractLinks, linkAtOffsetInLine, pickBestCandidate } from '../src/shared/wikilink'

describe('extractLinks', () => {
  it('提取基本链接、别名、标题与位置信息', () => {
    const text = '第一行\n\n见 [[笔记A]] 和 [[文件夹/笔记B#小节|别名]]。'
    const links = extractLinks(text)

    expect(links).toHaveLength(2)
    expect(links[0]).toMatchObject({ target: '笔记A', line: 3 })
    expect(links[0].alias).toBeUndefined()
    expect(links[0].heading).toBeUndefined()
    expect(links[1]).toMatchObject({ target: '文件夹/笔记B', heading: '小节', alias: '别名', line: 3 })
    expect(text.slice(links[1].start, links[1].end)).toBe('[[文件夹/笔记B#小节|别名]]')
    expect(links[1].context).toContain('[[文件夹/笔记B#小节|别名]]')
  })

  it('忽略行内代码与围栏代码块中的伪链接', () => {
    const text = ['`[[行内]]`', '```', '[[围栏]]', '```', '[[真实]]'].join('\n')
    expect(extractLinks(text).map((link) => link.target)).toEqual(['真实'])
  })

  it('忽略反斜杠转义的链接', () => {
    expect(extractLinks('\\[\\[不是链接]]')).toHaveLength(0)
  })

  it('跳过空目标（仅标题的链接）', () => {
    expect(extractLinks('[[#只有标题]]')).toHaveLength(0)
  })

  it('拒绝跨行链接', () => {
    expect(extractLinks('[[跨\n行]]')).toHaveLength(0)
  })
})

describe('linkAtOffsetInLine', () => {
  const line = '见 [[笔记A]] 尾'

  it('命中链接区间内部', () => {
    expect(linkAtOffsetInLine(line, 4)?.target).toBe('笔记A')
    expect(linkAtOffsetInLine(line, line.indexOf('[['))?.target).toBe('笔记A')
  })

  it('链接区间外返回 null', () => {
    expect(linkAtOffsetInLine(line, 0)).toBeNull()
    expect(linkAtOffsetInLine(line, line.length - 1)).toBeNull()
    expect(linkAtOffsetInLine(line, line.length + 3)).toBeNull()
  })

  it('转义链接不命中', () => {
    const escaped = '\\[\\[不是链接]]'
    expect(linkAtOffsetInLine(escaped, 2)).toBeNull()
  })
})

describe('pickBestCandidate', () => {
  it('同目录优先', () => {
    expect(pickBestCandidate(['a/笔记.md', 'b/笔记.md'], 'a/其它.md', '笔记')).toBe('a/笔记.md')
  })

  it('层级浅优先', () => {
    expect(pickBestCandidate(['x/y/笔记.md', 'x/笔记.md'], 'z/其它.md', '笔记')).toBe('x/笔记.md')
  })

  it('字母序兜底', () => {
    expect(pickBestCandidate(['b/笔记.md', 'a/笔记.md'], 'z/其它.md', '笔记')).toBe('a/笔记.md')
  })

  it('大小写精确匹配优先', () => {
    expect(pickBestCandidate(['dir/Note.md', 'dir/note.md'], 'dir/x.md', 'note')).toBe('dir/note.md')
  })
})
