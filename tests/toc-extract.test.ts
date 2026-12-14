// tests/toc-extract.test.ts
import { expect, it } from 'vitest'
import { buildLocalToc } from '../src/renderer/src/lib/toc/toc-extract'

it('五类文档都能构造本地树', () => {
  expect(buildLocalToc({ kind: 'markdown', text: '# 标题' })[0].target).toMatchObject({ kind: 'line', line: 1 })
  expect(buildLocalToc({ kind: 'html', text: '<h1>标题</h1>' })[0].target).toMatchObject({ kind: 'line', line: 1 })
  expect(buildLocalToc({ kind: 'word', html: '<h1>引言</h1>' })[0].target).toMatchObject({ kind: 'anchor' })
  expect(buildLocalToc({ kind: 'ppt', slides: [{ index: 1, title: '封面' }] })[0].target).toMatchObject({ kind: 'slide', index: 1 })
  expect(buildLocalToc({ kind: 'pdf', pdfPages: [], outline: [{ title: '第一章', page: 3 }] })[0].target).toMatchObject({ kind: 'page', page: 3 })
})
