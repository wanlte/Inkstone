import { expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { extractPdfPages } from '../src/renderer/src/lib/tools/pdf-extract'

it('从真实 PDF 取回每页文本项', async () => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([595, 842])
  page.drawText('Chapter One', { x: 50, y: 780, size: 24, font })
  page.drawText('Body text', { x: 50, y: 740, size: 12, font })
  const bytes = await doc.save()
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const pages = await extractPdfPages(ab)
  expect(pages).toHaveLength(1)
  expect(pages[0].items.some((i) => i.str.includes('Chapter One'))).toBe(true)
  expect(pages[0].items.some((i) => i.str.includes('Body text'))).toBe(true)
})
