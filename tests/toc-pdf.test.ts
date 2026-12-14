// tests/toc-pdf.test.ts
import { expect, it } from 'vitest'
import { inferPdfHeadings, outlineToToc, pdfPagesToToc } from '../src/shared/toc-pdf'
import type { PdfTextPage } from '../src/shared/pdf-text-layout'

const pages: PdfTextPage[] = [
  {
    pageNumber: 1,
    items: [
      { str: '大标题', x: 0, y: 700, fontSize: 24 },
      { str: '正文正文正文', x: 0, y: 650, fontSize: 12 }
    ]
  },
  {
    pageNumber: 2,
    items: [
      { str: '第二节', x: 0, y: 700, fontSize: 18 },
      { str: '更多正文', x: 0, y: 650, fontSize: 12 }
    ]
  }
]

it('字号启发式推断标题并记录页码', () => {
  const headings = inferPdfHeadings(pages)
  expect(headings.map((h) => h.title)).toEqual(['大标题', '第二节'])
  expect(headings[0].target).toEqual({ kind: 'page', page: 1 })
  expect(headings[1].target).toEqual({ kind: 'page', page: 2 })
  expect(headings[0].level).toBeGreaterThanOrEqual(headings[1].level)
})

it('空文本页返回空；超长文本行不算标题', () => {
  expect(inferPdfHeadings([])).toEqual([])
  expect(inferPdfHeadings([{ pageNumber: 1, items: [{ str: '字'.repeat(80), x: 0, y: 0, fontSize: 40 }] }])).toEqual([])
})

it('书签 outline 直接转页码树', () => {
  const tree = outlineToToc([{ title: '第一章', page: 3 }, { title: '第二章', page: 9 }])
  expect(tree.map((n) => n.target)).toEqual([
    { kind: 'page', page: 3 },
    { kind: 'page', page: 9 }
  ])
  expect(pdfPagesToToc(pages)[0].title).toBe('大标题')
})
