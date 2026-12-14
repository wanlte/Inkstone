import { expect, it } from 'vitest'
import { IPC } from '../src/shared/ipc'

it('AI 目录 IPC 通道固定', () => {
  expect(IPC.tocGenerate).toBe('toc:generate')
  expect(IPC.aiSummarizeDoc).toBe('ai:summarize-doc')
})

it('通道常量无重复', () => {
  const values = Object.values(IPC)
  expect(new Set(values).size).toBe(values.length)
})
