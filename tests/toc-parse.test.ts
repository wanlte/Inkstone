// tests/toc-parse.test.ts
import { describe, expect, it } from 'vitest'
import { docxHtmlToToc, htmlSourceToToc, markdownToToc, slidesToToc } from '../src/shared/toc-parse'
import { slugify } from '../src/shared/toc-model'

describe('Markdown 标题解析', () => {
  it('各级标题带行号与 slug', () => {
    const tree = markdownToToc('# 第一章\n正文\n## 1.1 概述\n### 细节\n###### 六级\n非标题')
    expect(tree).toHaveLength(1)
    expect(tree[0].title).toBe('第一章')
    expect(tree[0].target).toEqual({ kind: 'line', line: 1, slug: slugify('第一章') })
    expect(tree[0].children[0].title).toBe('1.1 概述')
    expect(tree[0].children[0].target).toMatchObject({ line: 3 })
  })
  it('空文档 / 无标题返回空树', () => {
    expect(markdownToToc('')).toEqual([])
    expect(markdownToToc('普通文本\n第二行')).toEqual([])
  })
})

describe('HTML 标题解析', () => {
  it('h1-h6 源码带行号', () => {
    const tree = htmlSourceToToc('<html>\n<h1>标题 A</h1>\n<div><h3>子标题</h3></div>')
    expect(tree).toHaveLength(1)
    expect(tree[0].target).toMatchObject({ kind: 'line', line: 2 })
    expect(tree[0].children[0].title).toBe('子标题')
  })
  it('Word(mammoth) HTML 用 anchor 目标', () => {
    const tree = docxHtmlToToc('<h1>引言</h1><h2>背景</h2>')
    expect(tree[0].target).toEqual({ kind: 'anchor', slug: slugify('引言') })
  })
})

it('PPT 每页 title → slide 目标', () => {
  const tree = slidesToToc([{ index: 1, title: '封面' }, { index: 2, title: '目录' }])
  expect(tree.map((n) => n.target)).toEqual([
    { kind: 'slide', index: 1 },
    { kind: 'slide', index: 2 }
  ])
})
