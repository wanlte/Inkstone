import { useEffect, useMemo, useState } from 'react'
import type { TitleEntry } from '@shared/types'
import { isManagedFile } from '@shared/app-files'
import { api } from '../../api'

interface Props {
  initial: string[]
  onSave: (paths: string[]) => void
  onClose: () => void
}

const MAX_PINNED = 5

export function SourcePicker({ initial, onSave, onClose }: Props): React.JSX.Element {
  const [titles, setTitles] = useState<TitleEntry[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>(initial)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    api.links
      .titles()
      .then((list) => {
        if (!cancelled) setTitles(list.filter((entry) => !isManagedFile(entry.path)))
      })
      .catch(() => {
        if (!cancelled) setTitles([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const list = keyword
      ? titles.filter(
          (entry) =>
            entry.name.toLowerCase().includes(keyword) ||
            entry.path.toLowerCase().includes(keyword)
        )
      : titles
    return [...list].sort((a, b) => a.path.localeCompare(b.path, 'zh-Hans-CN'))
  }, [titles, query])

  const toggle = (rel: string): void => {
    setSelected((current) => {
      if (current.includes(rel)) return current.filter((item) => item !== rel)
      if (current.length >= MAX_PINNED) return current
      return [...current, rel]
    })
  }

  const canSave = selected.length === 0 || selected.length >= 2

  return (
    <div
      className="capture-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="capture-card source-picker-card" role="dialog" aria-modal="true">
        <div className="source-picker-head">
          <strong>固定参考笔记</strong>
          <span>
            已选 {selected.length}/{MAX_PINNED}
          </span>
        </div>
        <p className="op-hint">
          聊天时优先依据这 2–5 篇笔记，并统计回答是否引用它们。留空保存可取消固定。
        </p>
        <input
          className="search-input"
          autoFocus
          placeholder="筛选笔记…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="source-picker-list">
          {loading ? (
            <div className="panel-empty">正在读取笔记…</div>
          ) : filtered.length === 0 ? (
            <div className="panel-empty">没有匹配的笔记。</div>
          ) : (
            filtered.map((entry) => {
              const checked = selected.includes(entry.path)
              return (
                <label
                  key={entry.path}
                  className={`source-picker-item ${checked ? 'selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && selected.length >= MAX_PINNED}
                    onChange={() => toggle(entry.path)}
                  />
                  <span className="source-picker-main">
                    <span className="source-picker-name">{entry.name}</span>
                    <span className="source-picker-path">{entry.path}</span>
                  </span>
                </label>
              )
            })
          )}
        </div>
        {!canSave && <div className="ai-error">至少选择 2 篇；不固定请留空保存。</div>}
        <div className="capture-actions">
          <button onClick={onClose}>取消</button>
          <button disabled={!canSave} onClick={() => onSave(selected)}>
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
