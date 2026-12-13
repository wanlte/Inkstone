import { expect, it, vi } from 'vitest'

// runner.ts 顶层 import api.ts（内部读 window.api），node 下必须先 mock
vi.mock('../src/renderer/src/api', () => ({
  api: { vault: { tree: vi.fn(async () => []) } }
}))

import { runTool, registerHandler } from '../src/renderer/src/lib/tools/runner'
import type { ToolId } from '../src/shared/tool-registry'

it('按 id 分发到处理函数，并把产物写回任务', async () => {
  const handler = vi.fn(async () => ['产物.md'])
  registerHandler('csv-to-md' as ToolId, handler)
  const outputs = await runTool('csv-to-md' as ToolId, '数据.csv', {})
  expect(outputs).toEqual(['产物.md'])
  expect(handler).toHaveBeenCalledWith('数据.csv', {})
})

it('未注册的处理函数抛人话错误', async () => {
  await expect(runTool('md-to-csv' as ToolId, 'a.md', {})).rejects.toThrow('尚未实现')
})
