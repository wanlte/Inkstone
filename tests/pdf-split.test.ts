import { expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  createBinary: vi.fn(),
  append: vi.fn(),
  tree: vi.fn()
}))

vi.mock('../src/renderer/src/api', () => ({
  api: {
    file: {
      readAny: mocks.readAny,
      createBinary: mocks.createBinary,
      create: vi.fn(),
      systemFont: vi.fn(),
      read: vi.fn()
    },
    vault: { tree: mocks.tree },
    events: { append: mocks.append }
  }
}))

import { pdfSplit } from '../src/renderer/src/lib/tools/handlers/pdf-split'

async function makePdf(pages: number): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i += 1) doc.addPage()
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

it('按页码范围拆分为多个新 PDF，原文件不动', async () => {
  mocks.readAny.mockResolvedValue({ data: await makePdf(5), rel: '报告.pdf', mtime: 1, size: 1 })
  mocks.tree.mockResolvedValue([])
  mocks.createBinary.mockImplementation(async (rel: string, data: ArrayBuffer) => {
    return { rel, mtime: 1, size: data.byteLength }
  })
  mocks.append.mockResolvedValue(undefined)

  const outputs = await pdfSplit('报告.pdf', { pageRanges: '1-2, 4' })
  expect(outputs).toEqual(['报告-1-2.pdf', '报告-4.pdf'])
  expect(mocks.createBinary).toHaveBeenCalledTimes(2)
  const firstData = mocks.createBinary.mock.calls[0][1] as ArrayBuffer
  const secondData = mocks.createBinary.mock.calls[1][1] as ArrayBuffer
  expect((await PDFDocument.load(firstData)).getPageCount()).toBe(2)
  expect((await PDFDocument.load(secondData)).getPageCount()).toBe(1)
  expect(mocks.append).toHaveBeenCalledTimes(1)
})
