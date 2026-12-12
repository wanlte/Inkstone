import { useMemo } from 'react'
import { isReadOnlyDoc } from '@shared/file-kind'
import { countText } from '@shared/text-stats'
import { useDocStore, type DocStatus } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'

const STATUS_TEXT: Record<DocStatus, string> = {
  idle: '',
  dirty: '未保存',
  saving: '保存中…',
  saved: '已保存',
  conflict: '有冲突',
  deleted: '文件已删除'
}

export function StatusBar(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const content = useDocStore((s) => s.content)
  const status = useDocStore((s) => s.status)
  const activeKind = useDocStore((s) => s.activeKind)
  const isDoc = isReadOnlyDoc(activeKind)
  const viewMode = useUiStore((s) => s.viewMode)
  const focusMode = useUiStore((s) => s.focusMode)
  const typewriter = useUiStore((s) => s.typewriter)
  const toggleFocus = useUiStore((s) => s.toggleFocus)
  const toggleTypewriter = useUiStore((s) => s.toggleTypewriter)

  const counts = useMemo(() => countText(content), [content])
  const split = viewMode === 'split'

  return (
    <footer className="statusbar">
      <span className="statusbar-path" title={path ?? ''}>
        {path ?? '就绪'}
      </span>
      <span className="spacer" />
      {path && status !== 'idle' && status !== 'saved' && (
        <span className="statusbar-item">{STATUS_TEXT[status]}</span>
      )}
      {path && isDoc && <span className="statusbar-item">只读文档</span>}
      {path && !isDoc && (
        <span className="statusbar-item">
          {counts.words} 词 · {counts.chars} 字符
        </span>
      )}
      <button
        className={`statusbar-toggle ${focusMode ? 'active' : ''}`}
        disabled={split}
        title={split ? '分屏模式下不可用' : '专注模式'}
        onClick={toggleFocus}
      >
        专注
      </button>
      <button
        className={`statusbar-toggle ${typewriter ? 'active' : ''}`}
        disabled={split}
        title={split ? '分屏模式下不可用' : '打字机模式'}
        onClick={toggleTypewriter}
      >
        打字机
      </button>
    </footer>
  )
}
