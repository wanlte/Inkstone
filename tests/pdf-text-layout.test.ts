import { expect, it } from 'vitest'
import {
  looksLikeScan,
  pageItemsToMarkdown,
  pdfPagesToMarkdown,
  type PdfTextItem
} from '../src/shared/pdf-text-layout'

const item = (str: string, x: number, y: number, fontSize = 12): PdfTextItem =>
  ({ str, x, y, fontSize })

it('字号显著大于正文的行识别为标题；同行按 x 排序', () => {
  const md = pageItemsToMarkdown({
    pageNumber: 1,
    items: [
      item('正文', 50, 700),
      item('年度报告', 50, 780, 24),
      item('第二列', 300, 700)
    ]
  })
  expect(md).toContain('## 年度报告')
  expect(md.indexOf('年度报告')).toBeLessThan(md.indexOf('正文'))
  expect(md).toContain('正文 第二列')
})

it('扫描件（无文本层）返回空串并给出提示', () => {
  expect(looksLikeScan([{ pageNumber: 1, items: [item('   ', 0, 0)] }])).toBe(true)
  expect(pdfPagesToMarkdown([{ pageNumber: 1, items: [item('   ', 0, 0)] }])).toContain('未检测到文本层')
})

it('多页输出带页码注释，不丢正文', () => {
  const md = pdfPagesToMarkdown([
    { pageNumber: 1, items: [item('第一页正文', 50, 700)] },
    { pageNumber: 2, items: [item('第二页正文', 50, 700)] }
  ])
  expect(md).toContain('<!-- 第 1 页 -->')
  expect(md).toContain('<!-- 第 2 页 -->')
  expect(md).toContain('第二页正文')
})
