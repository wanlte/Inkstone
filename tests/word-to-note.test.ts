import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  create: vi.fn(),
  append: vi.fn(),
  tree: vi.fn()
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

vi.mock('../src/renderer/src/lib/tools/docx-extract', () => ({
  docxToHtml: vi.fn(async () => '<h1>方案标题</h1><p>正文</p>')
}))

import { wordToNote } from '../src/renderer/src/lib/tools/handlers/word-to-note'

it('Word → md：写同目录笔记、套模板、记事件', async () => {
  const ab = new ArrayBuffer(8)
  mocks.readAny.mockResolvedValue({ data: ab, rel: '资料/方案.docx', mtime: 1, size: 8 })
  mocks.tree.mockResolvedValue([])
  mocks.create.mockResolvedValue({ rel: '资料/方案.md', content: '', mtime: 1 })
  mocks.append.mockResolvedValue(undefined)

  const outputs = await wordToNote('资料/方案.docx', {})
  expect(outputs).toEqual(['资料/方案.md'])
  expect(mocks.create).toHaveBeenCalledTimes(1)
  const [rel, content] = mocks.create.mock.calls[0]
  expect(rel).toBe('资料/方案.md')
  expect(content).toContain('# 【方案】方案标题')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})
