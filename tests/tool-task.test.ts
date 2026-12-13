import { expect, it } from 'vitest'
import {
  createTask,
  advanceTask,
  finishTask,
  failTask,
  cancelTask,
  runningCount,
  splitResults,
  type ToolTask
} from '../src/shared/tool-task'

it('任务生命周期：进行中 → 完成', () => {
  let task: ToolTask = createTask('t1', 'CSV 转表格', 3)
  expect(task.status).toBe('running')
  expect(runningCount([task])).toBe(1)
  task = advanceTask(task, ['a.md'], 1)
  expect(task.done).toBe(1)
  expect(task.outputs).toEqual(['a.md'])
  task = finishTask(task)
  expect(task.status).toBe('done')
  expect(runningCount([task])).toBe(0)
})

it('失败与部分失败：失败项单独列出，不污染产物清单', () => {
  let task = createTask('t2', '批量抽取', 2)
  task = advanceTask(task, ['ok.md'], 1)
  task = failTask(task, '坏文件.pdf', '未检测到文本层')
  expect(task.status).toBe('partial')
  expect(task.outputs).toEqual(['ok.md'])
  expect(task.failures).toEqual([{ label: '坏文件.pdf', reason: '未检测到文本层' }])
  const split = splitResults(task)
  expect(split.success).toHaveLength(1)
  expect(split.failure).toHaveLength(1)
})

it('取消后不可再推进', () => {
  const task = cancelTask(createTask('t3', '拆分', 5))
  expect(task.status).toBe('cancelled')
  expect(advanceTask(task, [], 1)).toBe(task)
})
