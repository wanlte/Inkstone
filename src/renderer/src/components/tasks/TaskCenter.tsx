import { runningCount } from '@shared/tool-task'
import { isDocumentFile, isEditableFile } from '@shared/file-kind'
import { useTaskStore } from '../../stores/taskStore'
import { useDocStore } from '../../stores/docStore'

export function TaskCenter(): React.JSX.Element | null {
  const tasks = useTaskStore((s) => s.tasks)
  const collapsed = useTaskStore((s) => s.collapsed)
  const apply = useTaskStore((s) => s.apply)
  const toggleCollapsed = useTaskStore((s) => s.toggleCollapsed)
  if (tasks.length === 0) return null

  const active = runningCount(tasks)
  const done = tasks.filter((t) => t.status === 'done' || t.status === 'partial').length
  const open = (rel: string): void => {
    // .csv 产物不可预览，直接打开会走 file:read 断言失败；只在可预览类型上 openFile
    if (isEditableFile(rel) || isDocumentFile(rel)) void useDocStore.getState().openFile(rel)
  }

  return (
    <div className={`task-center${collapsed ? ' collapsed' : ''}`}>
      <div className="task-center-head" onClick={toggleCollapsed}>
        <span>任务中心</span>
        <span className="task-center-counts">
          {active > 0 ? `${active} 进行中` : `${done} 已完成`}
        </span>
        <span className="task-center-caret">{collapsed ? '▴' : '▾'}</span>
      </div>
      {!collapsed && (
        <div className="task-center-list">
          {tasks.map((task) => (
            <div className="task-center-item" key={task.id}>
              <div className="task-center-title">
                <span>{task.title}</span>
                <span className="task-center-status">{task.status}</span>
              </div>
              <div className="task-center-progress">
                <div
                  className="task-center-bar"
                  style={{ width: `${task.total > 0 ? Math.min(100, (task.done / task.total) * 100) : 100}%` }}
                />
                <span>{task.done}/{task.total}</span>
              </div>
              {task.hint && <div className="task-center-hint">{task.hint}</div>}
              {task.outputs.length > 0 && (
                <div className="task-center-outputs">
                  {task.outputs.map((rel) => (
                    <button key={rel} onClick={() => open(rel)} title={rel}>{rel.split('/').pop()}</button>
                  ))}
                </div>
              )}
              {task.failures.length > 0 && (
                <div className="task-center-failures">
                  {task.failures.map((f) => (
                    <div key={f.label} title={f.reason}>
                      {f.label}：{f.reason}
                    </div>
                  ))}
                </div>
              )}
              <div className="task-center-actions">
                {task.status === 'running' && (
                  <button onClick={() => apply({ type: 'cancel', id: task.id })}>取消</button>
                )}
              </div>
            </div>
          ))}
          <div className="task-center-foot">
            <button onClick={() => apply({ type: 'clearFinished' })}>清除已完成</button>
          </div>
        </div>
      )}
    </div>
  )
}
