/** G8 任务中心的纯数据模型；UI 只负责渲染，不在这里碰 React */
export type ToolTaskStatus = 'running' | 'done' | 'partial' | 'failed' | 'cancelled'

export interface TaskFailure {
  label: string
  reason: string
}

export interface ToolTask {
  id: string
  title: string
  status: ToolTaskStatus
  done: number
  total: number
  outputs: string[]
  failures: TaskFailure[]
  hint: string
}

export function createTask(id: string, title: string, total: number): ToolTask {
  return { id, title, status: 'running', done: 0, total, outputs: [], failures: [], hint: '' }
}

export function advanceTask(task: ToolTask, outputs: string[], done: number): ToolTask {
  if (task.status !== 'running') return task
  return {
    ...task,
    done,
    outputs: [...task.outputs, ...outputs],
    status: done >= task.total ? 'done' : 'running'
  }
}

export function finishTask(task: ToolTask): ToolTask {
  if (task.status !== 'running') return task
  return { ...task, done: Math.max(task.done, task.total), status: 'done' }
}

export function failTask(task: ToolTask, label: string, reason: string): ToolTask {
  if (task.status !== 'running') return task
  const failures = [...task.failures, { label, reason }]
  return {
    ...task,
    failures,
    status: failures.length >= task.total ? 'failed' : 'partial'
  }
}

export function cancelTask(task: ToolTask): ToolTask {
  if (task.status !== 'running') return task
  return { ...task, status: 'cancelled', hint: '已取消' }
}

export function runningCount(tasks: readonly ToolTask[]): number {
  return tasks.filter((task) => task.status === 'running').length
}

export function splitResults(
  task: ToolTask
): { success: string[]; failure: TaskFailure[] } {
  return { success: [...task.outputs], failure: [...task.failures] }
}
