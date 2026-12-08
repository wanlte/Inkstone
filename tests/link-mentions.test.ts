import { describe, expect, it } from 'vitest'
import { findUnlinkedMentions, findUnlinkedOccurrence } from '../src/shared/link-mentions'

const title = (name: string, dir = ''): { path: string; name: string } => ({
  path: dir ? `${dir}/${name}.md` : `${name}.md`,
  name
})

describe('findUnlinkedMentions', () => {
  it('找出正文中未链接的笔记标题', () => {
    const content = '今天在复习操作系统，顺带看了进程调度。'
    const result = findUnlinkedMentions(content, [title('操作系统')], '当前.md')
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ title: '操作系统', path: '操作系统.md', index: 5 })
    expect(result[0].snippet).toContain('操作系统')
  })

  it('已通过 wikilink 链接过的目标不再建议', () => {
    expect(findUnlinkedMentions('参见 [[操作系统]]。', [title('操作系统')], '当前.md')).toHaveLength(0)
  })

  it('带别名或目录路径的链接也算已链接', () => {
    const content = '参见 [[笔记/操作系统#调度|OS]]。'
    expect(findUnlinkedMentions(content, [title('操作系统', '笔记')], '当前.md')).toHaveLength(0)
  })

  it('跳过行内代码与围栏代码块中的命中', () => {
    const content = ['`操作系统`', '```', '操作系统', '```'].join('\n')
    expect(findUnlinkedMentions(content, [title('操作系统')], '当前.md')).toHaveLength(0)
  })

  it('跳过当前笔记自身与少于 2 字的标题', () => {
    const titles = [title('当前'), title('A'), title('操作系统')]
    const result = findUnlinkedMentions('当前 用到了 操作系统', titles, '当前.md')
    expect(result.map((item) => item.title)).toEqual(['操作系统'])
  })

  it('同名笔记只建议一次', () => {
    const titles = [title('操作系统', 'a'), title('操作系统', 'b')]
    const result = findUnlinkedMentions('复习操作系统', titles, '当前.md')
    expect(result).toHaveLength(1)
  })

  it('英文标题按单词边界匹配', () => {
    const titles = [title('Red')]
    expect(findUnlinkedMentions('The Reduced form', titles, '当前.md')).toHaveLength(0)
    expect(findUnlinkedMentions('Learn Red now', titles, '当前.md')).toHaveLength(1)
  })

  it('每篇笔记最多 3 处、按出现顺序排列', () => {
    const content = '操作系统 操作系统 操作系统 操作系统'
    const result = findUnlinkedMentions(content, [title('操作系统')], '当前.md')
    expect(result).toHaveLength(3)
    expect(result[0].index).toBeLessThan(result[1].index)
  })
})

describe('findUnlinkedOccurrence', () => {
  it('返回首个未链接出现的位置', () => {
    const content = '[[操作系统]] 之后又提到操作系统'
    const index = findUnlinkedOccurrence(content, '操作系统')
    expect(index).toBe(content.lastIndexOf('操作系统'))
  })

  it('只有代码或链接里的出现时返回 -1', () => {
    expect(findUnlinkedOccurrence('`操作系统`', '操作系统')).toBe(-1)
    expect(findUnlinkedOccurrence('[[操作系统]]', '操作系统')).toBe(-1)
  })
})
