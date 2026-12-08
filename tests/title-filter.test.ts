import { describe, expect, it } from 'vitest'
import type { TitleEntry } from '../src/shared/types'
import { filterTitles, scoreTitle } from '../src/shared/title-filter'

function entry(name: string, path = `${name}.md`): TitleEntry {
  return { name, path }
}

describe('scoreTitle', () => {
  it('按名称前缀 > 名称包含 > 路径包含 > 子序列排序', () => {
    const query = 'link'
    const prefix = scoreTitle(entry('Link示例', 'x.md'), query)
    const includes = scoreTitle(entry('超Link示例', 'x.md'), query)
    const pathOnly = scoreTitle(entry('无关', '目录/link说明.md'), query)
    const subseq = scoreTitle(entry('L-i-n-k', 'x.md'), query)

    expect(prefix).toBeGreaterThan(includes)
    expect(includes).toBeGreaterThan(pathOnly)
    expect(pathOnly).toBeGreaterThan(subseq)
    expect(subseq).toBeGreaterThanOrEqual(0)
  })

  it('完全不匹配返回 -1，空查询返回 0', () => {
    expect(scoreTitle(entry('欢迎'), 'zzz')).toBe(-1)
    expect(scoreTitle(entry('欢迎'), '   ')).toBe(0)
  })
})

describe('filterTitles', () => {
  const entries = [
    entry('链接示例', '笔记/链接示例.md'),
    entry('欢迎'),
    entry('超链接笔记', '归档/超链接笔记.md'),
    entry('Link参考', 'Link参考.md')
  ]

  it('空查询返回全部并遵守 limit', () => {
    expect(filterTitles(entries, '', 2)).toHaveLength(2)
  })

  it('前缀匹配优先于包含匹配', () => {
    const result = filterTitles(entries, '链接')
    expect(result[0].name).toBe('链接示例')
    expect(result.map((item) => item.name)).not.toContain('欢迎')
    expect(result.map((item) => item.name)).toContain('超链接笔记')
  })

  it('过滤掉不匹配项', () => {
    expect(filterTitles(entries, 'link').map((item) => item.name)).toEqual(['Link参考'])
  })
})
