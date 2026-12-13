import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  create: vi.fn(),
  append: vi.fn(),
  tree: vi.fn(),
  extractPdfPages: vi.fn()
}))

vi.mock('../src/renderer/src/api', () => ({
  api: {
    file: {
      readAny: mocks.readAny,
      create: mocks.create,
      systemFont: vi.fn(),
      createBinary: vi.fn(),
      read: vi.fn()
    },
    vault: { tree: mocks.tree },
    events: { append: mocks.append }
  }
}))

vi.mock('../src/renderer/src/lib/tools/pdf-extract', () => ({
  extractPdfPages: mocks.extractPdfPages
}))

import { pdfToNote } from '../src/renderer/src/lib/tools/handlers/pdf-to-note'

function setupMocks(): void {
  mocks.readAny.mockResolvedValue({ data: new ArrayBuffer(8), rel: '资料/报告.pdf', mtime: 1, size: 8 })
  mocks.tree.mockResolvedValue([])
  mocks.create.mockResolvedValue({ rel: '资料/报告.md', content: '', mtime: 1 })
  mocks.append.mockResolvedValue(undefined)
}

it('PDF → md：含页码注释与启发式折扣说明', async () => {
  setupMocks()
  mocks.extractPdfPages.mockResolvedValue([{
    pageNumber: 1,
    items: [{ str: '报告标题', x: 50, y: 700, fontSize: 20 }]
  }])

  const outputs = await pdfToNote('资料/报告.pdf', {})
  expect(outputs).toEqual(['资料/报告.md'])
  expect(mocks.create).toHaveBeenCalledTimes(1)
  const [rel, content] = mocks.create.mock.calls[0]
  expect(rel).toBe('资料/报告.md')
  expect(content).toContain('<!-- 第 1 页 -->')
  expect(content).toContain('启发式还原')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})

it('扫描件（无文本层）给出人话错误且不写产物', async () => {
  setupMocks()
  mocks.extractPdfPages.mockResolvedValue([{ pageNumber: 1, items: [] }])

  await expect(pdfToNote('资料/报告.pdf', {})).rejects.toThrow('未检测到文本层')
  expect(mocks.create).not.toHaveBeenCalled()
})
