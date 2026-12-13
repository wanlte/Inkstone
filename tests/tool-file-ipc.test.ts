import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown): void => {
      handlers.set(channel, fn)
    }
  },
  BrowserWindow: { getAllWindows: () => [] }
}))

import { IPC } from '../src/shared/ipc'
import { registerFileIpc } from '../src/main/ipc/file'
import { vaultService } from '../src/main/services/vault-service'

let workDir = ''
beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-file-ipc-'))
  const root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
  handlers.clear()
  registerFileIpc()
  void vaultService.open(root)
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function ab(text: string): ArrayBuffer {
  const b = Buffer.from(text, 'utf8')
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

it('三个 handler 均已注册', () => {
  expect(handlers.has(IPC.fileCreateBinary)).toBe(true)
  expect(handlers.has(IPC.fileReadAny)).toBe(true)
  expect(handlers.has(IPC.fileBackup)).toBe(true)
})

it('create-binary 写入产物；read-any 读回同一内容', async () => {
  const created = (await handlers.get(IPC.fileCreateBinary)!({}, '结果.csv', ab('a,b\n1,2\n'))) as { rel: string }
  expect(created.rel).toBe('结果.csv')
  const read = (await handlers.get(IPC.fileReadAny)!({}, '结果.csv')) as { data: ArrayBuffer; size: number }
  expect(Buffer.from(read.data).toString('utf8')).toBe('a,b\n1,2\n')
})

it('read-any 拒绝未放开的类型；backup 返回归档路径', async () => {
  await expect(handlers.get(IPC.fileReadAny)!({}, '秘密.xlsx')).rejects.toThrow('不支持')
  const archived = await handlers.get(IPC.fileBackup)!({}, '结果.csv')
  // 文件不存在时返回 null
  expect(archived).toBeNull()
})
