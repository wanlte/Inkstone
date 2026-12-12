import { useState } from 'react'
import { opKey } from '@shared/ai-file-ops'
import { isHtmlFile } from '@shared/file-kind'
import type { AiFileOpKind, AiFileOpSuggestion, AiFileOpsApplyItem } from '@shared/types'
import { api } from '../../api'
import { refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'

const KIND_LABEL: Record<AiFileOpKind, string> = {
  create: '新建',
  update: '改写',
  append: '追加',
  move: '移动'
}

function toApplyItem(op: AiFileOpSuggestion): AiFileOpsApplyItem {
  return {
    kind: op.kind,
    path: op.path,
    ...(op.to !== undefined ? { to: op.to } : {}),
    ...(op.content !== undefined ? { content: op.content } : {}),
    ...(op.mtime !== undefined ? { mtime: op.mtime } : {})
  }
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

function contentLineCount(content: string): number {
  return content.replace(/\s+$/, '').split('\n').length
}

interface Props {
  ops: AiFileOpSuggestion[]
}

export function AiFileOpsCard({ ops }: Props): React.JSX.Element {
  const [checked, setChecked] = useState<boolean[]>(() => ops.map(() => true))
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const [previewed, setPreviewed] = useState<ReadonlySet<number>>(new Set())
  const [applied, setApplied] = useState(false)
  const [undone, setUndone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const locked = busy || applied || undone
  const selectedCount = checked.filter(Boolean).length
  const allSelected = selectedCount === ops.length

  const toggle = (index: number): void => {
    if (locked) return
    setChecked((prev) => prev.map((value, i) => (i === index ? !value : value)))
  }

  const toggleAll = (): void => {
    if (locked) return
    setChecked(ops.map(() => !allSelected))
  }

  const toggleExpand = (index: number): void => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const togglePreview = (index: number): void => {
    setPreviewed((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const apply = async (): Promise<void> => {
    if (busy || applied || undone) return
    const items = ops.filter((_, index) => checked[index]).map(toApplyItem)
    if (items.length === 0) return

    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!(await useDocStore.getState().flushAll())) {
        setError('有笔记保存失败或存在冲突，已取消写入')
        return
      }
      const result = await api.ai.fileOpsApply({ items })
      for (const move of result.moves) {
        useDocStore.getState().retargetFile(move.from, move.to, move.mtime)
      }
      for (const rel of result.files) {
        await useDocStore.getState().refreshBufferFromDisk(rel).catch(() => undefined)
      }
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
      setApplied(true)
      setNotice(
        `已写入 ${result.applied} 项改动${result.skipped > 0 ? `，跳过 ${result.skipped} 项（文件已变化或不可写入）` : ''}`
      )
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const undo = async (): Promise<void> => {
    if (busy || !applied) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await api.ai.fileOpsUndo()
      for (const move of result.moves) {
        useDocStore.getState().retargetFile(move.from, move.to, move.mtime)
      }
      for (const rel of result.files) {
        await useDocStore.getState().refreshBufferFromDisk(rel).catch(() => undefined)
      }
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
      setApplied(false)
      setUndone(true)
      setNotice(
        `已撤销 ${result.restored} 项改动${result.skipped > 0 ? `，${result.skipped} 项因内容已变化被跳过` : ''}`
      )
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="file-ops-card">
      <div className="file-ops-head">
        <strong>文件改动预览</strong>
        <span className="file-ops-count">{ops.length} 项</span>
        <span className="spacer" />
        {!applied && !undone && (
          <label className="file-ops-check-all">
            <input type="checkbox" checked={allSelected} disabled={busy} onChange={toggleAll} />
            全选
          </label>
        )}
      </div>

      <div className="file-ops-list">
        {ops.map((op, index) => (
          <div key={opKey(op)} className={`file-ops-item${checked[index] ? '' : ' unchecked'}`}>
            <label className="file-ops-item-head">
              <input
                type="checkbox"
                checked={checked[index]}
                disabled={locked}
                onChange={() => toggle(index)}
              />
              <span className={`file-ops-kind ${op.kind}`}>{KIND_LABEL[op.kind]}</span>
              <span className="file-ops-path" title={op.kind === 'move' ? `${op.path} → ${op.to}` : op.path}>
                {op.kind === 'move' ? `${op.path} → ${op.to}` : op.path}
              </span>
            </label>
            {op.summary && <div className="file-ops-summary">{op.summary}</div>}
            {op.reason && <div className="file-ops-reason">{op.reason}</div>}
            {op.content !== undefined && op.kind !== 'move' && (
              <div className="file-ops-content">
                <button className="file-ops-toggle" onClick={() => toggleExpand(index)}>
                  {expanded.has(index) ? '收起内容' : `查看内容（${contentLineCount(op.content)} 行）`}
                </button>
                {(op.kind === 'create' || op.kind === 'update') && isHtmlFile(op.path) && (
                  <button className="file-ops-toggle" onClick={() => togglePreview(index)}>
                    {previewed.has(index) ? '收起预览' : '预览效果'}
                  </button>
                )}
                {expanded.has(index) && <pre className="file-ops-pre">{op.content}</pre>}
                {previewed.has(index) && op.content !== undefined && (
                  <iframe
                    className="html-preview-frame card"
                    title={`预览 ${op.path}`}
                    sandbox="allow-scripts"
                    srcDoc={op.content}
                  />
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {notice && <div className="file-ops-notice">{notice}</div>}
      {error && <div className="ai-error">{error}</div>}

      <div className="file-ops-actions">
        <span className="file-ops-hint">
          {undone
            ? '这次改动已全部回退。'
            : applied
              ? '改动已写入磁盘，再次修改直接继续对话即可。'
              : '勾选要保留的改动，写入后仍可整批撤销。'}
        </span>
        <span className="spacer" />
        {applied ? (
          <button onClick={() => void undo()} disabled={busy}>
            {busy ? '撤销中…' : '撤销这次写入'}
          </button>
        ) : undone ? null : (
          <button onClick={() => void apply()} disabled={busy || selectedCount === 0}>
            {busy ? '写入中…' : `写入选中 ${selectedCount} 项`}
          </button>
        )}
      </div>
    </div>
  )
}
