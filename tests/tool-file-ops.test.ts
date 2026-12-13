import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] }
}))

import { createToolFile } from '../src/main/services/file-ops'

let workDir = ''
let root = ''
beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-tool-write-'))
  root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function toArrayBuffer(text: string): ArrayBuffer {
  const bytes = Buffer.from(text, 'utf8')
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

it('产物写入：新文件成功、内容正确；目录不存在则失败', async () => {
  await expect(createToolFile(root, '资料/结果.csv', toArrayBuffer('x'))).rejects.toThrow('文件夹不存在')
  mkdirSync(path.join(root, '资料'), { recursive: true })
  const result = await createToolFile(root, '资料/结果.csv', toArrayBuffer('a,b\n1,2\n'))
  expect(result.rel).toBe('资料/结果.csv')
  expect(readFileSync(path.join(root, '资料/结果.csv'), 'utf8')).toBe('a,b\n1,2\n')
})

it('产物写入：拒绝非白名单扩展名与保留目录', async () => {
  await expect(createToolFile(root, 'a.xlsx', toArrayBuffer('x'))).rejects.toThrow('只允许')
  await expect(createToolFile(root, 'plugins/a.csv', toArrayBuffer('x'))).rejects.toThrow('保留')
})

it('产物写入：同名文件拒绝覆盖（wx）', async () => {
  mkdirSync(path.join(root, '资料'), { recursive: true })
  await createToolFile(root, '资料/结果.csv', toArrayBuffer('first'))
  await expect(createToolFile(root, '资料/结果.csv', toArrayBuffer('second'))).rejects.toThrow('同名')
  expect(readFileSync(path.join(root, '资料/结果.csv'), 'utf8')).toBe('first')
})
