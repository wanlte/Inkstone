import { useEffect, useMemo, useRef, useState } from 'react'
import type { AiFolderLinkPreview, AiFolderLinkSuggestion } from '@shared/types'
import { api } from '../../api'
import { refreshTitles } from '../../lib/titles'
import { usageText } from '../../lib/usage-format'
import { useDocStore } from '../../stores/docStore'

interface Props {
  dir: string
  onClose: () => void
}

function itemKey(suggestion: AiFolderLinkSuggestion): string {
  return `${suggestion.from}\u0000${suggestion.to}`
}

export function FolderLinkDialog({ dir, onClose }: Props): React.JSX.Element {
  const [preview, setPreview] = useState<AiFolderLinkPreview | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [phase, setPhase] = useState<'loading' | 'preview' | 'error'>('loading')
  const [error, setError] = useState('')
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState(false)
  const [notice, setNotice] = useState('')
  const startedRef = useRef(false)

  const analyze = async (): Promise<void> => {
    setPhase('loading')
    setError('')
    setNotice('')
    setPreview(null)
    setApplied(false)
    try {
      const data = await api.ai.folderLinksPreview(dir)
      setPreview(data)
      const keys = data.groups.flatMap((group) => group.suggestions.map(itemKey))
      setSelected(new Set(keys))
      setPhase('preview')
    } catch (err) {
      setPhase('error')
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void analyze()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const allKeys = useMemo(
    () => (preview ? preview.groups.flatMap((group) => group.suggestions.map(itemKey)) : []),
    [preview]
  )
  const allSelected = allKeys.length > 0 && allKeys.every((key) => selected.has(key))
  const totalSuggestions = allKeys.length

  const toggle = (key: string): void => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleAll = (): void => {
    setSelected(allSelected ? new Set() : new Set(allKeys))
  }

  const apply = async (): Promise<void> => {
    if (!preview || selected.size === 0 || applying) return
    const items = preview.groups.flatMap((group) =>
      group.suggestions
        .filter((suggestion) => selected.has(itemKey(suggestion)))
        .map((suggestion) => ({
          from: suggestion.from,
          to: suggestion.to,
          reason: suggestion.reason
        }))
    )
    if (items.length === 0) return

    setApplying(true)
    setError('')
    setNotice('')
    try {
      if (!(await useDocStore.getState().flushAll())) {
        setError('有笔记保存失败或存在冲突，已取消写入')
        return
      }
      const result = await api.ai.folderLinksApply({ dir, items })
      for (const rel of result.files) {
        await useDocStore.getState().refreshBufferFromDisk(rel)
      }
      void refreshTitles()
      setApplied(true)
      setNotice(
        `已写入 ${result.applied} 条链接${result.skipped > 0 ? `，跳过 ${result.skipped} 条` : ''}，影响 ${result.files.length} 篇笔记`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setApplying(false)
    }
  }

  const undo = async (): Promise<void> => {
    setApplying(true)
    setError('')
    setNotice('')
    try {
      const result = await api.ai.folderLinksUndo()
      for (const rel of result.files) {
        await useDocStore.getState().refreshBufferFromDisk(rel)
      }
      void refreshTitles()
      setApplied(false)
      setNotice(
        `已撤销 ${result.restored} 篇笔记的链接${result.skipped > 0 ? `，${result.skipped} 篇因内容已变化被跳过` : ''}`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setApplying(false)
    }
  }

  return (
    <div
      className="capture-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !applying) onClose()
      }}
    >
      <div className="capture-card folder-link-card" role="dialog" aria-modal="true">
        <div className="folder-link-head">
          <div>
            <strong>AI 自动链接</strong>
            <span className="folder-link-dir">{dir || '知识库根目录'}</span>
          </div>
          <button className="folder-link-close" onClick={onClose} disabled={applying}>
            关闭
          </button>
        </div>

        {phase === 'loading' && (
          <div className="folder-link-loading">
            正在读取该文件夹的笔记并调用 DeepSeek 分析，可能需要几十秒…
          </div>
        )}

        {phase === 'error' && (
          <div className="folder-link-error-box">
            <div className="ai-error">{error}</div>
            <div className="folder-link-actions">
              <button onClick={() => void analyze()} disabled={applying}>
                重试
              </button>
              <button onClick={onClose}>关闭</button>
            </div>
          </div>
        )}

        {phase === 'preview' && preview && (
          <>
            <div className="folder-link-summary">
              <span>
                分析 {preview.analyzed} 篇，推荐 {totalSuggestions} 条
                {preview.skipped > 0 ? `，跳过已有链接 ${preview.skipped} 条` : ''}
              </span>
              {preview.usage && <span className="folder-link-usage">{usageText(preview.usage)}</span>}
            </div>

            {totalSuggestions === 0 ? (
              <div className="folder-link-empty">
                没有找到新的可链接笔记对。可以换一个文件夹，或先补充笔记内容再试。
              </div>
            ) : (
              <>
                <div className="folder-link-toolbar">
                  <label className="folder-link-select-all">
                    <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                    全选
                  </label>
                  <span className="folder-link-count">
                    已选 {selected.size} / {totalSuggestions} 条
                  </span>
                  <span className="spacer" />
                  <button onClick={() => void analyze()} disabled={applying}>
                    重新分析
                  </button>
                </div>
                <div className="folder-link-list">
                  {preview.groups.map((group) => (
                    <div key={group.rel} className="folder-link-group">
                      <div className="folder-link-group-head" title={group.rel}>
                        {group.rel}
                      </div>
                      {group.suggestions.map((suggestion) => {
                        const key = itemKey(suggestion)
                        return (
                          <label key={key} className="folder-link-item">
                            <input
                              type="checkbox"
                              checked={selected.has(key)}
                              disabled={applied}
                              onChange={() => toggle(key)}
                            />
                            <div className="folder-link-body">
                              <div className="folder-link-line">
                                <span className={`folder-link-kind ${suggestion.kind}`}>
                                  {suggestion.kind === 'inline' ? '正文内联' : '相关笔记'}
                                </span>
                                <span className="folder-link-target">→ {suggestion.title}</span>
                              </div>
                              <div className="folder-link-reason">{suggestion.reason}</div>
                              <div className="folder-link-snippet">{suggestion.snippet}</div>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </>
            )}

            {notice && <div className="folder-link-notice">{notice}</div>}
            {error && <div className="ai-error">{error}</div>}

            <div className="folder-link-actions">
              {applied ? (
                <button onClick={() => void undo()} disabled={applying}>
                  {applying ? '处理中…' : '撤销这次写入'}
                </button>
              ) : (
                <button
                  onClick={() => void apply()}
                  disabled={applying || selected.size === 0 || totalSuggestions === 0}
                >
                  {applying ? '写入中…' : `写入 ${selected.size} 条链接`}
                </button>
              )}
              <button onClick={onClose} disabled={applying}>
                关闭
              </button>
            </div>
            <div className="folder-link-hint">
              内联链接会直接替换正文中首次出现的笔记标题；没有出现的标题会追加到文末「## 相关笔记」。
            </div>
          </>
        )}
      </div>
    </div>
  )
}
