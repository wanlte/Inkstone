import MarkdownIt from 'markdown-it'
import { expect, it } from 'vitest'
import { injectHeadingIds, installTocSlug } from '../src/renderer/src/lib/toc/toc-markdown-it'
import { slugify } from '../src/shared/toc-model'
import { parseHtmlHeadings } from '../src/shared/toc-parse'

it('预览标题 id 与目录 slug 同源', () => {
  const md = new MarkdownIt()
  installTocSlug(md)
  const html = md.render('# 第一章 概述\n\n## 子标题')
  expect(html).toContain(`id="${slugify('第一章 概述')}"`)
  expect(html).toContain(`id="${slugify('子标题')}"`)
})

it('Word HTML 标题注入同源 id（已有 id 不覆盖）', () => {
  const html = injectHeadingIds('<h1>引言</h1><h2 id="keep">  背景  </h2>')
  expect(html).toContain(`id="${slugify('引言')}"`)
  expect(html).toContain('id="keep"')
})

it('Word 标题含 & 时注入 id 与目录 slug 一致', () => {
  const html = '<h1>研发 &amp; 设计</h1><h2>R&amp;D 计划</h2><h3>A &lt; B 比较</h3>'
  const injected = injectHeadingIds(html)
  const headings = parseHtmlHeadings(html, false)

  const domIds = [...injected.matchAll(/id="([^"]+)"/g)].map((m) => m[1])
  const slugs = headings.map((h) => (h.target.kind === 'anchor' ? h.target.slug : ''))

  expect(domIds).toEqual(slugs)
  expect(domIds).toHaveLength(3)
})

it('Word 标题含引号时注入 id 不含裸引号', () => {
  const html = '<h1>A "quoted" title</h1><h2>back\\slash</h2>'
  const injected = injectHeadingIds(html)
  const ids = [...injected.matchAll(/id="([^"]*)"/g)].map((m) => m[1])
  expect(ids).toHaveLength(2)
  for (const id of ids) {
    expect(id).not.toContain('"')
    expect(id).not.toContain('\\')
  }
})
