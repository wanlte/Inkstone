import { expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { addPageNumbers } from '../src/renderer/src/lib/pdf-edit'

async function makePdf(pages: number): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i += 1) doc.addPage()
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

it('添加页码：跳过首页，产出仍可打开', async () => {
  const result = await addPageNumbers(await makePdf(3), {
    fontBytes: null,
    start: 1,
    skipFirst: true,
    position: 'bottom-right',
    fontSize: 10
  })
  expect(result.message).toContain('2 页')
  const reopened = await PDFDocument.load(result.data)
  expect(reopened.getPageCount()).toBe(3)
})
