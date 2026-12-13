import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  create: vi.fn(),
  append: vi.fn(),
  tree: vi.fn(),
  summarizeDoc: vi.fn(),
  docxToHtml: vi.fn(),
  extractPdfPages: vi.fn(),
  parsePptx: vi.fn(),
  slidesToMarkdown: vi.fn()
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
    events: { append: mocks.append },
    ai: { summarizeDoc: mocks.summarizeDoc }
  }
}))

vi.mock('../src/renderer/src/lib/tools/docx-extract', () => ({ docxToHtml: mocks.docxToHtml }))
vi.mock('../src/renderer/src/lib/tools/pdf-extract', () => ({ extractPdfPages: mocks.extractPdfPages }))
vi.mock('../src/renderer/src/lib/tools/ppt-extract', () => ({
  parsePptx: mocks.parsePptx,
  slidesToMarkdown: mocks.slidesToMarkdown
}))

import { docSummary } from '../src/renderer/src/lib/tools/handlers/doc-summary'

function setupMocks(): void {
  mocks.readAny.mockResolvedValue({ data: new ArrayBuffer(8), rel: '资料/方案.docx', mtime: 1, size: 8 })
  mocks.docxToHtml.mockResolvedValue('<h1>方案</h1><p>正文</p>')
  mocks.tree.mockResolvedValue([])
  mocks.create.mockResolvedValue({ rel: '资料/方案.md', content: '', mtime: 1 })
  mocks.append.mockResolvedValue(undefined)
  mocks.summarizeDoc.mockResolvedValue({
    conclusion: '结论',
    points: ['P'],
    terms: [],
    questions: [],
    calls: 2
  })
}

it('AI 摘要：调用 summarizeDoc 并写入带调用次数的笔记', async () => {
  setupMocks()
  const outputs = await docSummary('资料/方案.docx', { useAi: true })
  expect(outputs).toEqual(['资料/方案.md'])
  expect(mocks.summarizeDoc).toHaveBeenCalledTimes(1)
  const [rel, content] = mocks.create.mock.calls[0]
  expect(rel).toBe('资料/方案.md')
  expect(content).toContain('核心结论')
  expect(content).toContain('本次调用 2 次')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})

it('AI 关闭时给出人话错误且不调用 AI、不写产物', async () => {
  setupMocks()
  await expect(docSummary('资料/方案.docx', { useAi: false })).rejects.toThrow('已在右键菜单中关闭')
  expect(mocks.summarizeDoc).not.toHaveBeenCalled()
  expect(mocks.create).not.toHaveBeenCalled()
})
