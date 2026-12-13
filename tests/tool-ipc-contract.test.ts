import { expect, it } from 'vitest'
import { IPC } from '../src/shared/ipc'

it('P0 工具新增 IPC 通道常量固定', () => {
  expect(IPC.fileCreateBinary).toBe('file:create-binary')
  expect(IPC.fileReadAny).toBe('file:read-any')
  expect(IPC.fileBackup).toBe('file:backup')
  expect(IPC.aiSummarizeDoc).toBe('ai:summarize-doc')
})

it('通道常量无重复', () => {
  const values = Object.values(IPC)
  expect(new Set(values).size).toBe(values.length)
})
