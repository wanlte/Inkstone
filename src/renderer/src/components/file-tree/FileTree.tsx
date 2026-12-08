import { useState, type ReactNode } from 'react'
import type { TreeNode } from '@shared/types'
import { splitManagedNodes } from '../../lib/tree-managed'
import { useDocStore } from '../../stores/docStore'

interface Props {
  nodes: TreeNode[]
}

const MANAGED_KEY = '__managed__'

export function FileTree({ nodes }: Props): React.JSX.Element {
  const activePath = useDocStore((s) => s.path)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set([MANAGED_KEY])
  )
  const { regular, managed } = splitManagedNodes(nodes)

  if (regular.length === 0 && managed.length === 0) {
    return <div className="tree-empty">这个文件夹里没有 .md 文件</div>
  }

  const toggleDir = (dirPath: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(dirPath)) next.delete(dirPath)
      else next.add(dirPath)
      return next
    })
  }

  const renderNodes = (list: TreeNode[], depth: number): ReactNode =>
    list.map((node) => {
      const indent = { paddingLeft: `${8 + depth * 14}px` }
      if (node.type === 'dir') {
        const isCollapsed = collapsed.has(node.path)
        return (
          <div key={node.path}>
            <div className="tree-row dir" style={indent} onClick={() => toggleDir(node.path)}>
              <span className="caret">{isCollapsed ? '▸' : '▾'}</span>
              {node.name}
            </div>
            {!isCollapsed && renderNodes(node.children, depth + 1)}
          </div>
        )
      }
      return (
        <div
          key={node.path}
          className={`tree-row file${node.path === activePath ? ' active' : ''}`}
          style={indent}
          title={node.path}
          onClick={() => void useDocStore.getState().openFile(node.path)}
        >
          {node.name.replace(/\.md$/i, '')}
        </div>
      )
    })

  return (
    <div className="tree">
      {renderNodes(regular, 0)}
      {managed.length > 0 && (
        <div>
          <div
            className="tree-row dir"
            style={{ paddingLeft: '8px' }}
            onClick={() => toggleDir(MANAGED_KEY)}
          >
            <span className="caret">{collapsed.has(MANAGED_KEY) ? '▸' : '▾'}</span>
            学习文件（{managed.length}）
          </div>
          {!collapsed.has(MANAGED_KEY) &&
            managed.map((node) => (
              <div
                key={node.path}
                className={`tree-row file${node.path === activePath ? ' active' : ''}`}
                style={{ paddingLeft: '22px' }}
                title={node.path}
                onClick={() => void useDocStore.getState().openFile(node.path)}
              >
                {node.name.replace(/\.md$/i, '')}
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
