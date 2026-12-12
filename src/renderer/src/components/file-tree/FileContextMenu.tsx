import { useEffect } from 'react'
import type { TreeNode } from '@shared/types'

interface Props {
  x: number
  y: number
  node: TreeNode | null
  onNewNote: () => void
  onNewHtml: () => void
  onNewDir: () => void
  onRename: () => void
  onMove: () => void
  onDelete: () => void
  onAiLinks: () => void
  onUndoLinks: () => void
  undoFiles: number
  onClose: () => void
}

export function FileContextMenu({
  x,
  y,
  node,
  onNewNote,
  onNewHtml,
  onNewDir,
  onRename,
  onMove,
  onDelete,
  onAiLinks,
  onUndoLinks,
  undoFiles,
  onClose
}: Props): React.JSX.Element {
  useEffect(() => {
    const close = (): void => onClose()
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('blur', close)
    }
  }, [onClose])

  const left = Math.min(x, window.innerWidth - 200)
  const top = Math.min(y, window.innerHeight - 280)

  return (
    <div
      className="tree-menu"
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {(node === null || node.type === 'dir') && (
        <>
          <button onClick={onNewNote}>新建笔记</button>
          <button onClick={onNewHtml}>新建 HTML 页面</button>
          <button onClick={onNewDir}>新建文件夹</button>
          <div className="tree-menu-sep" />
          <button onClick={onAiLinks}>AI 自动链接…</button>
          {undoFiles > 0 && (
            <button onClick={onUndoLinks}>撤销上次 AI 链接（{undoFiles} 篇）</button>
          )}
        </>
      )}
      {node?.type === 'file' && (
        <>
          <button onClick={onRename}>重命名</button>
          <button onClick={onMove}>移动到…</button>
          <div className="tree-menu-sep" />
          <button onClick={onDelete}>移入 .archive</button>
        </>
      )}
      {node?.type === 'dir' && (
        <>
          <div className="tree-menu-sep" />
          <button onClick={onDelete}>移入 .archive</button>
        </>
      )}
    </div>
  )
}
