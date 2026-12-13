import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isDocumentFile, isEditableFile, isHtmlFile } from '@shared/file-kind'
import type { TreeNode } from '@shared/types'
import { createTask } from '@shared/tool-task'
import type { ToolId } from '@shared/tool-registry'
import { api } from '../../api'
import { runTool } from '../../lib/tools/runner'
import '../../lib/tools/handlers'
import { splitManagedNodes } from '../../lib/tree-managed'
import { refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'
import { nextTaskId, useTaskStore } from '../../stores/taskStore'
import { useVaultStore } from '../../stores/vaultStore'
import { FileContextMenu } from './FileContextMenu'
import { FileOpDialog } from './FileOpDialog'
import { FolderLinkDialog } from './FolderLinkDialog'

interface Props {
  nodes: TreeNode[]
  /** 由外部（侧栏「新建」菜单）请求打开新建对话框；token 变化即触发一次 */
  createRequest?: { kind: 'new-note' | 'new-dir'; token: number } | null
}

interface MenuState {
  x: number
  y: number
  node: TreeNode | null
  dirRel: string
}

type DialogState =
  | { kind: 'new-note'; dirRel: string }
  | { kind: 'new-html'; dirRel: string }
  | { kind: 'new-dir'; dirRel: string }
  | { kind: 'rename'; node: TreeNode }
  | { kind: 'move'; node: TreeNode }

const MANAGED_KEY = '__managed__'

function docBadge(path: string): string | null {
  const lower = path.toLowerCase()
  if (lower.endsWith('.pdf')) return 'PDF'
  if (lower.endsWith('.docx')) return 'WORD'
  if (lower.endsWith('.pptx')) return 'PPT'
  if (lower.endsWith('.csv')) return 'CSV'
  return null
}

function parentDirOf(rel: string): string {
  return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
}

export function FileTree({ nodes, createRequest }: Props): React.JSX.Element {
  const activePath = useDocStore((s) => s.path)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set([MANAGED_KEY])
  )
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [aiLinkDir, setAiLinkDir] = useState<string | null>(null)
  const [undoFiles, setUndoFiles] = useState(0)
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { regular, managed } = splitManagedNodes(nodes)

  // 外部「新建」菜单请求：新建到当前打开笔记所在目录，无则落在根目录
  useEffect(() => {
    if (!createRequest) return
    const dirRel = activePath ? parentDirOf(activePath) : ''
    if (createRequest.kind === 'new-note') setDialog({ kind: 'new-note', dirRel })
    else setDialog({ kind: 'new-dir', dirRel })
  }, [createRequest, activePath])

  const showNotice = (message: string): void => {
    setNotice(message)
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => {
      noticeTimer.current = null
      setNotice('')
    }, 4000)
  }

  const refreshUndoInfo = (): void => {
    void api.ai
      .folderLinksUndoInfo()
      .then((info) => setUndoFiles(info.available ? info.files : 0))
      .catch(() => setUndoFiles(0))
  }

  const toggleDir = (dirPath: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(dirPath)) next.delete(dirPath)
      else next.add(dirPath)
      return next
    })
  }

  const openRootMenu = (event: React.MouseEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, node: null, dirRel: '' })
    refreshUndoInfo()
  }

  const openNodeMenu = (event: React.MouseEvent<HTMLDivElement>, node: TreeNode): void => {
    event.preventDefault()
    event.stopPropagation()
    setMenu({
      x: event.clientX,
      y: event.clientY,
      node,
      dirRel: node.type === 'dir' ? node.path : parentDirOf(node.path)
    })
    refreshUndoInfo()
  }

  const handleDelete = async (node: TreeNode): Promise<void> => {
    const label = node.type === 'file' ? node.name.replace(/\.md$/i, '') : node.name
    if (!window.confirm(`将「${label}」移入知识库 .archive？可从 .archive 手动恢复。`)) return
    if (!(await useDocStore.getState().flushAll())) return
    try {
      await api.file.trash(node.path)
      await useDocStore.getState().closeTabsUnder(node.path)
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      useDocStore.setState({ lastError: `删除失败：${message}` })
    }
  }

  const [aiDisabled, setAiDisabled] = useState<ReadonlySet<ToolId>>(() => new Set())

  const runToolForNode = async (id: ToolId, rel: string): Promise<void> => {
    const taskId = nextTaskId()
    useTaskStore.getState().apply({
      type: 'add',
      task: createTask(taskId, `工具：${id}`, 1)
    })
    try {
      const outputs = await runTool(id, rel, { useAi: !aiDisabled.has(id) })
      useTaskStore.getState().apply({
        type: 'patch',
        id: taskId,
        patch: { done: 1, outputs, status: 'done' }
      })
      void useVaultStore.getState().refreshTree()
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      useTaskStore.getState().apply({ type: 'patch', id: taskId, patch: { status: 'failed', hint: reason } })
      showNotice(`工具失败：${reason}`)
    }
  }

  const renderNodes = (list: TreeNode[], depth: number): ReactNode =>
    list.map((node) => {
      const indent = { paddingLeft: `${8 + depth * 14}px` }
      if (node.type === 'dir') {
        const isCollapsed = collapsed.has(node.path)
        return (
          <div key={node.path}>
            <div
              className="tree-row dir"
              style={indent}
              onClick={() => toggleDir(node.path)}
              onContextMenu={(event) => openNodeMenu(event, node)}
            >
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
          onClick={() => {
            if (isEditableFile(node.path) || isDocumentFile(node.path)) {
              void useDocStore.getState().openFile(node.path)
            } else {
              showNotice('该类型暂不支持预览，请通过右键「工具」处理')
            }
          }}
          onContextMenu={(event) => openNodeMenu(event, node)}
        >
          <span className="tree-file-name">
            {isDocumentFile(node.path) ? node.name : node.name.replace(/\.md$/i, '')}
          </span>
          {isHtmlFile(node.path) && <span className="tree-html-badge">HTML</span>}
          {docBadge(node.path) && <span className="tree-doc-badge">{docBadge(node.path)}</span>}
        </div>
      )
    })

  const handleUndoLinks = async (): Promise<void> => {
    if (!window.confirm(`撤销上次 AI 批量链接？将恢复 ${undoFiles} 篇笔记的写入前内容。`)) return
    try {
      if (!(await useDocStore.getState().flushAll())) return
      const result = await api.ai.folderLinksUndo()
      for (const rel of result.files) {
        await useDocStore.getState().refreshBufferFromDisk(rel)
      }
      void refreshTitles()
      setUndoFiles(0)
      showNotice(
        `已撤销 ${result.restored} 篇笔记的链接${result.skipped > 0 ? `，${result.skipped} 篇因内容已变化被跳过` : ''}`
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      useDocStore.setState({ lastError: `撤销 AI 链接失败：${message}` })
    }
  }

  return (
    <div className="tree" onContextMenu={openRootMenu}>
      {notice && <div className="tree-notice">{notice}</div>}
      {regular.length === 0 && managed.length === 0 ? (
        <div className="tree-empty">
          这个文件夹里没有可打开的文件（.md / .html / .pdf / .docx / .pptx）
        </div>
      ) : (
        <>
          {renderNodes(regular, 0)}
          {managed.length > 0 && (
            <div>
              <div
                className="tree-row dir"
                style={{ paddingLeft: '8px' }}
                onClick={() => toggleDir(MANAGED_KEY)}
                onContextMenu={(event) => event.stopPropagation()}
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
                    onContextMenu={(event) => event.stopPropagation()}
                  >
                    {node.name.replace(/\.md$/i, '')}
                  </div>
                ))}
            </div>
          )}
        </>
      )}

      {menu && (
        <FileContextMenu
          x={menu.x}
          y={menu.y}
          node={menu.node}
          onNewNote={() => {
            const dirRel = menu.dirRel
            setMenu(null)
            setDialog({ kind: 'new-note', dirRel })
          }}
          onNewHtml={() => {
            const dirRel = menu.dirRel
            setMenu(null)
            setDialog({ kind: 'new-html', dirRel })
          }}
          onNewDir={() => {
            const dirRel = menu.dirRel
            setMenu(null)
            setDialog({ kind: 'new-dir', dirRel })
          }}
          onRename={() => {
            const node = menu.node
            setMenu(null)
            if (node?.type === 'file') setDialog({ kind: 'rename', node })
          }}
          onMove={() => {
            const node = menu.node
            setMenu(null)
            if (node?.type === 'file') setDialog({ kind: 'move', node })
          }}
          onDelete={() => {
            const node = menu.node
            setMenu(null)
            if (node) void handleDelete(node)
          }}
          onAiLinks={() => {
            const dirRel = menu.dirRel
            setMenu(null)
            setAiLinkDir(dirRel)
          }}
          onUndoLinks={() => {
            setMenu(null)
            void handleUndoLinks()
          }}
          onTool={(id) => {
            const node = menu.node
            setMenu(null)
            if (node?.type === 'file') void runToolForNode(id, node.path)
          }}
          aiEnabled={(id) => !aiDisabled.has(id)}
          onToggleAi={(id) => {
            setAiDisabled((prev) => {
              const next = new Set(prev)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }}
          undoFiles={undoFiles}
          onClose={() => setMenu(null)}
        />
      )}

      {dialog?.kind === 'new-note' && (
        <FileOpDialog
          kind="new-note"
          dirRel={dialog.dirRel}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'new-html' && (
        <FileOpDialog
          kind="new-html"
          dirRel={dialog.dirRel}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'new-dir' && (
        <FileOpDialog kind="new-dir" dirRel={dialog.dirRel} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'rename' && (
        <FileOpDialog kind="rename" node={dialog.node} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'move' && (
        <FileOpDialog
          kind="move"
          node={dialog.node}
          nodes={nodes}
          onClose={() => setDialog(null)}
        />
      )}

      {aiLinkDir !== null && (
        <FolderLinkDialog dir={aiLinkDir} onClose={() => setAiLinkDir(null)} />
      )}
    </div>
  )
}
