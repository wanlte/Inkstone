// tests/toc-model.test.ts
import { describe, expect, it } from 'vitest'
import { buildTocTree, flattenToc, isJumpable, normalizeHeading, slugify } from '../src/shared/toc-model'

describe('slug 规则同源', () => {
  it('slugify 稳定且处理空白与标点', () => {
    expect(slugify('Hello World')).toBe('hello-world')
    expect(slugify('  概述  章节  ')).toBe('概述-章节')
    expect(slugify('A/B:C')).toBe('a-b-c')
    expect(slugify('***')).toBe('section')
  })
  it('归一化匹配忽略空白与标点', () => {
    expect(normalizeHeading('第一章 概述')).toBe('第一章概述')
    expect(normalizeHeading('第一章  概述')).toBe(normalizeHeading('第一章 概述'))
    expect(normalizeHeading('AI-概述')).toBe(normalizeHeading('AI 概述'))
  })
  it('slugify 输出不含 CSS 选择器危险字符', () => {
    for (const t of ['The "Big Bang" Theory', "it's", 'a\\b', 'a-"q"\\b']) {
      const s = slugify(t)
      expect(s).not.toContain('"')
      expect(s).not.toContain('\\')
      expect(() => `[id="${s}"]`).not.toThrow()
    }
  })
})

it('buildTocTree 按 level 正确嵌套', () => {
  const tree = buildTocTree([
    { title: 'A', level: 1, target: { kind: 'line', line: 1 } },
    { title: 'B', level: 3, target: { kind: 'line', line: 2 } },
    { title: 'C', level: 2, target: { kind: 'line', line: 3 } },
    { title: 'D', level: 1, target: { kind: 'line', line: 4 } }
  ], 'local')
  expect(tree.map((n) => n.title)).toEqual(['A', 'D'])
  expect(tree[0].children[0].title).toBe('B')
  expect(tree[0].children[1].title).toBe('C')
})

it('flattenToc 尊重折叠状态', () => {
  const tree = buildTocTree([
    { title: 'A', level: 1, target: { kind: 'line', line: 1 } },
    { title: 'B', level: 2, target: { kind: 'line', line: 2 } }
  ], 'local')
  expect(flattenToc(tree)).toHaveLength(2)
  expect(flattenToc(tree, { [tree[0].id]: true })).toHaveLength(1)
})

it('isJumpable 判定 none 不可跳', () => {
  expect(isJumpable({ kind: 'none' })).toBe(false)
  expect(isJumpable({ kind: 'line', line: 1 })).toBe(true)
})
