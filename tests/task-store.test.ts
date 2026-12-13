import { expect, it } from 'vitest'

// taskStore 依赖 zustand 但不依赖 window，可在 node 下测
import { applyTaskEvent } from '../src/renderer/src/stores/taskStore'
import { createTask } from '../src/shared/tool-task'

it('store 事件迁移：注册任务、推进、取消、清理已完成', () => {
  let state = { tasks: [] as ReturnType<typeof createTask>[] }
  state = applyTaskEvent(state, { type: 'add', task: createTask('t1', '拆分', 2) })
  expect(state.tasks).toHaveLength(1)
  state = applyTaskEvent(state, { type: 'patch', id: 't1', patch: { done: 1 } })
  expect(state.tasks[0].done).toBe(1)
  state = applyTaskEvent(state, { type: 'cancel', id: 't1' })
  expect(state.tasks[0].status).toBe('cancelled')
  state = applyTaskEvent(state, { type: 'clearFinished' })
  expect(state.tasks).toHaveLength(0)
})
