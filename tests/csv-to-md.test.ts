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

import { csvToMd } from '../src/renderer/src/lib/tools/handlers/csv-to-md'

function bomCsv(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode('\uFEFF' + text)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

it('CSV → md 表格笔记：写同目录产物、记事件', async () => {
  mocks.readAny.mockResolvedValue({ data: bomCsv('列,值\r\n甲,1\r\n'), rel: '资料/数据.csv', mtime: 1, size: 1 })
  mocks.tree.mockResolvedValue([])
  mocks.create.mockResolvedValue({ rel: '资料/数据.md', content: '', mtime: 1 })
  mocks.append.mockResolvedValue(undefined)

  const outputs = await csvToMd('资料/数据.csv', {})
  expect(outputs).toEqual(['资料/数据.md'])
  expect(mocks.create).toHaveBeenCalledTimes(1)
  const [rel, content] = mocks.create.mock.calls[0]
  expect(rel).toBe('资料/数据.md')
  expect(content).toContain('| 列 | 值 |')
  expect(content).toContain('| --- | --- |')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})

it('空 CSV 给出人话错误且不写产物', async () => {
  mocks.readAny.mockResolvedValue({ data: bomCsv(''), rel: '资料/空.csv', mtime: 1, size: 1 })
  mocks.tree.mockResolvedValue([])
  await expect(csvToMd('资料/空.csv', {})).rejects.toThrow('CSV 文件是空的')
  expect(mocks.create).not.toHaveBeenCalled()
})
