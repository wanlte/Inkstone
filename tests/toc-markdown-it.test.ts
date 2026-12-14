import MarkdownIt from 'markdown-it'
import { expect, it } from 'vitest'
import { injectHeadingIds, installTocSlug } from '../src/renderer/src/lib/toc/toc-markdown-it'
import { slugify } from '../src/shared/toc-model'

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
