import { create } from 'zustand'
import { cancelTask, runningCount, type ToolTask } from '@shared/tool-task'

export type TaskEvent =
  | { type: 'add'; task: ToolTask }
  | { type: 'patch'; id: string; patch: Partial<ToolTask> }
  | { type: 'cancel'; id: string }
  | { type: 'clearFinished' }

export interface TaskState {
  tasks: ToolTask[]
  collapsed: boolean
  apply: (event: TaskEvent) => void
  toggleCollapsed: () => void
  activeCount: () => number
}

/** 纯迁移函数，便于单测；zustand 仅做薄封装 */
export function applyTaskEvent<S extends { tasks: ToolTask[] }>(state: S, event: TaskEvent): S {
  switch (event.type) {
    case 'add':
      return { ...state, tasks: [...state.tasks.slice(-19), event.task] }
    case 'patch':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === event.id ? { ...task, ...event.patch } : task
        )
      }
    case 'cancel':
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === event.id ? cancelTask(task) : task))
      }
    case 'clearFinished':
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.status === 'running')
      }
  }
}

let taskSeq = 0
export function nextTaskId(): string {
  taskSeq += 1
  return `task-${Date.now()}-${taskSeq}`
}

export const useTaskStore = create<TaskState>((set, get) => ({
  tasks: [],
  collapsed: true,
  apply: (event) => set((state) => applyTaskEvent(state, event)),
  toggleCollapsed: () => set((state) => ({ collapsed: !state.collapsed })),
  activeCount: () => runningCount(get().tasks)
}))
