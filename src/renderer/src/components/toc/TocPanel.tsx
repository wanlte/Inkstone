import { useEffect, useState } from 'react'
import type { TocTarget } from '@shared/toc-model'
import { parseMarkdownHeadings } from '@shared/toc-parse'
import { dispatchTocJump, recalibrateLineTarget } from '../../lib/toc/toc-nav'
import { useDocStore } from '../../stores/docStore'
import { useTocStore } from '../../stores/tocStore'
import { buildTocViewRows } from './toc-panel-model'

export function TocPanel(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const kind = useDocStore((s) => s.activeKind)
  const content = useDocStore((s) => s.content)
  const binary = useDocStore((s) => s.binaryData)
  const tree = useTocStore((s) => s.tree)
  const mode = useTocStore((s) => s.mode)
  const status = useTocStore((s) => s.status)
  const message = useTocStore((s) => s.message)
  const activeId = useTocStore((s) => s.activeId)
  const storePath = useTocStore((s) => s.path)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!path) return
    void useTocStore.getState().ensureLocal({ path, kind, content, binary })
  }, [path, kind, content, binary])

  useEffect(() => {
    if (storePath && storePath !== path) useTocStore.getState().invalidate(path)
  }, [path, storePath])

  const rows = buildTocViewRows(tree, collapsed)

  const handlePick = (node: (typeof rows)[number]['node']): void => {
    if (node.target.kind === 'none') return
    let target: TocTarget = node.target
    if (mode === 'local' && target.kind === 'line' && (kind === 'markdown' || kind === 'html')) {
      const fresh = kind === 'markdown'
        ? parseMarkdownHeadings(content).map((h) => ({
            title: h.title,
            line: h.target.kind === 'line' ? h.target.line : 1,
            slug: h.target.kind === 'line' ? h.target.slug : undefined
          }))
        : []
      target = recalibrateLineTarget(target, node.title, fresh)
    }
    try {
      dispatchTocJump(target, kind)
    } catch {
      /* 跳转失败不应阻断目录项激活与高亮 */
    }
    useTocStore.getState().activate(node.id)
  }

  return (
    <div className="toc-panel">
      <div className="toc-toolbar">
        <div className="toc-mode">
          <button className={mode === 'local' ? 'active' : ''} onClick={() => useTocStore.getState().setMode('local')}>
            本地
          </button>
          <button className={mode === 'ai' ? 'active' : ''} onClick={() => useTocStore.getState().setMode('ai')}>
            AI
          </button>
        </div>
        <button className="toc-generate" disabled={status === 'loading'} onClick={() => void useTocStore.getState().generate()}>
          {status === 'loading' ? '生成中…' : 'AI 生成'}
        </button>
      </div>
      {status === 'loading' && <div className="toc-hint">正在调用 AI 生成目录…</div>}
      {message && <div className="toc-hint warning">{message}</div>}
      <div className="toc-list">
        {rows.length === 0 && <div className="panel-empty">该文档没有可生成目录的标题</div>}
        {rows.map((row) => (
          <div
            key={row.node.id}
            className={`toc-row${row.jumpable ? '' : ' disabled'}${activeId === row.node.id ? ' active' : ''}`}
            style={{ paddingLeft: 8 + row.depth * 14 }}
            title={row.jumpable ? row.node.title : '原文中无对应位置'}
            onClick={() => handlePick(row.node)}
          >
            <button
              className="toc-fold"
              onClick={(event) => {
                event.stopPropagation()
                setCollapsed((prev) => ({ ...prev, [row.node.id]: !prev[row.node.id] }))
              }}
            >
              {row.node.children.length ? (collapsed[row.node.id] ? '▸' : '▾') : '·'}
            </button>
            <span className="toc-level">H{row.node.level}</span>
            <span className="toc-title">{row.node.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
