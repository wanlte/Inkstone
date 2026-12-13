import { beforeEach, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  systemFont: vi.fn(),
  createBinary: vi.fn(),
  append: vi.fn(),
  tree: vi.fn()
}))

vi.mock('../src/renderer/src/api', () => ({
  api: {
    file: {
      readAny: mocks.readAny,
      systemFont: mocks.systemFont,
      createBinary: mocks.createBinary,
      create: vi.fn(),
      read: vi.fn()
    },
    vault: { tree: mocks.tree },
    events: { append: mocks.append }
  }
}))

// 页码绘制由 T26 测试覆盖；此处只验证执行器编排逻辑
vi.mock('../src/renderer/src/lib/pdf-edit', () => ({
  addPageNumbers: vi.fn(async () => ({ data: new ArrayBuffer(4), message: '已在 2 页添加页码' }))
}))

import { addPageNumbers } from '../src/renderer/src/lib/pdf-edit'
import { pdfAddPageNumbers } from '../src/renderer/src/lib/tools/handlers/pdf-add-page-numbers'

async function makePdf(pages: number): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i += 1) doc.addPage()
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createBinary.mockImplementation(async (rel: string) => ({ rel, mtime: 1, size: 1 }))
  mocks.append.mockResolvedValue(undefined)
})

it('中文字体缺失时给出人话错误且不写产物', async () => {
  mocks.readAny.mockResolvedValue({ data: await makePdf(2), rel: '报告.pdf', mtime: 1, size: 1 })
  mocks.tree.mockResolvedValue([])
  mocks.systemFont.mockResolvedValue(null)

  await expect(pdfAddPageNumbers('报告.pdf', {})).rejects.toThrow('中文字体')
  expect(addPageNumbers).not.toHaveBeenCalled()
  expect(mocks.createBinary).not.toHaveBeenCalled()
  expect(mocks.append).not.toHaveBeenCalled()
})

it('生成带页码的新 PDF，原文件不动', async () => {
  mocks.readAny.mockResolvedValue({ data: await makePdf(2), rel: '报告.pdf', mtime: 1, size: 1 })
  mocks.tree.mockResolvedValue([])
  const fontBytes = new ArrayBuffer(8)
  mocks.systemFont.mockResolvedValue(fontBytes)

  const outputs = await pdfAddPageNumbers('报告.pdf', {
    start: 2,
    skipFirst: true,
    position: 'bottom-right',
    fontSize: 12
  })

  expect(outputs).toEqual(['报告-页码.pdf'])
  expect(addPageNumbers).toHaveBeenCalledTimes(1)
  const [data, options] = vi.mocked(addPageNumbers).mock.calls[0]
  expect(data).toBeInstanceOf(ArrayBuffer)
  expect(options.fontBytes).toBe(fontBytes)
  expect(options.start).toBe(2)
  expect(options.skipFirst).toBe(true)
  expect(options.position).toBe('bottom-right')
  expect(options.fontSize).toBe(12)
  expect(mocks.createBinary).toHaveBeenCalledTimes(1)
  expect(mocks.createBinary.mock.calls[0][0]).toBe('报告-页码.pdf')
  expect(mocks.append).toHaveBeenCalledTimes(1)
  expect(mocks.append.mock.calls[0][0]).toMatchObject({
    type: 'import',
    input: '报告.pdf',
    output: '报告-页码.pdf',
    sources: ['报告.pdf']
  })
})
