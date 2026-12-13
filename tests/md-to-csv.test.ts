import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  createBinary: vi.fn(),
  append: vi.fn(),
  tree: vi.fn()
}))

vi.mock('../src/renderer/src/api', () => ({
  api: {
    file: {
      read: mocks.read,
      createBinary: mocks.createBinary,
      readAny: vi.fn(),
      create: vi.fn(),
      systemFont: vi.fn()
    },
    vault: { tree: mocks.tree },
    events: { append: mocks.append }
  }
}))

import { mdToCsv } from '../src/renderer/src/lib/tools/handlers/md-to-csv'

it('md 表格 → CSV 产物，记事件', async () => {
  mocks.read.mockResolvedValue({
    rel: '资料/笔记.md',
    content: '# 笔记\n\n| 列名 | 值 |\n| --- | --- |\n| 甲 | 1 |\n',
    mtime: 1
  })
  mocks.tree.mockResolvedValue([])
  mocks.createBinary.mockImplementation(async (rel: string) => ({ rel, mtime: 1, size: 1 }))
  mocks.append.mockResolvedValue(undefined)

  const outputs = await mdToCsv('资料/笔记.md', {})
  expect(outputs).toEqual(['资料/笔记.csv'])
  expect(mocks.createBinary).toHaveBeenCalledTimes(1)
  const [rel, data] = mocks.createBinary.mock.calls[0]
  expect(rel).toBe('资料/笔记.csv')
  const text = new TextDecoder('utf-8').decode(data as ArrayBuffer).replace(/^\uFEFF/, '')
  expect(text).toContain('列名')
  expect(text).toContain('甲')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})

it('没有表格时给出人话错误且不写产物', async () => {
  mocks.read.mockResolvedValue({ rel: '资料/笔记.md', content: '# 只有标题\n\n正文\n', mtime: 1 })
  mocks.tree.mockResolvedValue([])
  await expect(mdToCsv('资料/笔记.md', {})).rejects.toThrow('没有找到 Markdown 表格')
  expect(mocks.createBinary).not.toHaveBeenCalled()
})
