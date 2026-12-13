import { useEffect } from 'react'
import type { TreeNode } from '@shared/types'
import { TOOL_GROUP_LABELS, toolsForFile, type ToolId } from '@shared/tool-registry'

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
  onTool: (id: ToolId) => void
  aiEnabled: (id: ToolId) => boolean
  onToggleAi: (id: ToolId) => void
  undoFiles: number
  onClose: () => void
}

export function FileContextMenu({
  x, y, node, onNewNote, onNewHtml, onNewDir, onRename, onMove, onDelete,
  onAiLinks, onUndoLinks, onTool, aiEnabled, onToggleAi, undoFiles, onClose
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

  const left = Math.min(x, window.innerWidth - 240)
  const top = Math.min(y, window.innerHeight - 360)
  const tools = node?.type === 'file' ? toolsForFile(node.path) : []
  const groups = ['convert', 'extract', 'export'] as const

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
          {tools.length > 0 && (
            <>
              <div className="tree-menu-group-label">工具 ▸</div>
              {groups.map((group) => {
                const list = tools.filter((tool) => tool.group === group)
                if (list.length === 0) return null
                return (
                  <div key={group}>
                    <div className="tree-menu-group-sub">{TOOL_GROUP_LABELS[group]}</div>
                    {list.map((tool) => (
                      <button
                        key={tool.id}
                        className="tree-menu-tool"
                        title={tool.hint}
                        onClick={() => onTool(tool.id)}
                      >
                        {tool.name}{tool.needsAi ? (aiEnabled(tool.id) ? ' · AI 开' : ' · AI 关') : ''}
                      </button>
                    ))}
                  </div>
                )
              })}
              <button
                className="tree-menu-tool-toggle"
                onClick={() => onToggleAi('doc-summary')}
              >
                切换 AI 摘要工具（Q5）
              </button>
              <div className="tree-menu-sep" />
            </>
          )}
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
