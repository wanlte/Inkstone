// tests/toc-source.test.ts
import { expect, it, vi } from 'vitest'

vi.mock('../src/renderer/src/lib/tools/docx-extract', () => ({
  docxToHtml: vi.fn(async () => '<h1>引言</h1><p>正文</p>')
}))
vi.mock('../src/renderer/src/lib/tools/ppt-extract', () => ({
  parsePptx: vi.fn(async () => [{ index: 1, title: '封面', lines: [] }]),
  slidesToMarkdown: vi.fn(() => '## 第 1 页 封面')
}))
vi.mock('../src/renderer/src/lib/tools/pdf-extract', () => ({
  extractPdfPages: vi.fn(async () => [{ pageNumber: 1, items: [{ str: '标题', x: 0, y: 0, fontSize: 20 }] }])
}))
vi.mock('../src/renderer/src/lib/toc/pdf-outline', () => ({
  extractPdfOutlineSafely: vi.fn(async () => [])
}))

import { readTocSource } from '../src/renderer/src/lib/toc/toc-source'

const bin = new ArrayBuffer(2)

it('md/html 直接取文本', async () => {
  const md = await readTocSource({ kind: 'markdown', content: '# 标题', binary: null })
  expect(md.aiText).toBe('# 标题')
  expect(md.raw.kind).toBe('markdown')
  const html = await readTocSource({ kind: 'html', content: '<h1>页</h1>', binary: null })
  expect(html.raw.text).toBe('<h1>页</h1>')
})

it('word/ppt/pdf 走既有抽取能力', async () => {
  const word = await readTocSource({ kind: 'word', content: '', binary: bin })
  expect(word.raw.html).toContain('<h1>')
  const ppt = await readTocSource({ kind: 'ppt', content: '', binary: bin })
  expect(ppt.raw.slides?.[0].title).toBe('封面')
  const pdf = await readTocSource({ kind: 'pdf', content: '', binary: bin })
  expect(pdf.raw.pdfPages?.[0].pageNumber).toBe(1)
})

it('二进制缺失时抛明确错误', async () => {
  await expect(readTocSource({ kind: 'word', content: '', binary: null })).rejects.toThrow('重新打开')
})
