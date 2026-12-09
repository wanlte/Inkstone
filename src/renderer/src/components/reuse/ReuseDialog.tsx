import { useEffect, useMemo, useState } from 'react'
import { appendReuseRecord } from '@shared/note-template'
import { api } from '../../api'
import { todayString } from '../../lib/today'
import { useDocStore } from '../../stores/docStore'

interface Props {
  paths: string[]
  onClose: () => void
}

interface Item {
  rel: string
  before: string
  mtime: number
  status: 'idle' | 'saved' | 'skipped' | 'conflict' | 'error'
}

const STATUS_TEXT: Record<Item['status'], string> = {
  idle: '待确认',
  saved: '已回填',
  skipped: '无变化，跳过',
  conflict: '磁盘已变化，跳过',
  error: '读取失败，跳过'
}

export function ReuseDialog({ paths, onClose }: Props): React.JSX.Element {
  const [items, setItems] = useState<Item[]>([])
  const [activeRel, setActiveRel] = useState(paths[0] ?? '')
  const [purpose, setPurpose] = useState('')
  const [loading, setLoading] = useState(true)
  const [applying, setApplying] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const date = todayString()

  useEffect(() => {
    let alive = true
    const load = async (): Promise<void> => {
      const loaded: Item[] = []
      for (const rel of paths) {
        try {
          const data = await api.file.read(rel)
          loaded.push({ rel, before: data.content, mtime: data.mtime, status: 'idle' })
        } catch {
          loaded.push({ rel, before: '', mtime: 0, status: 'error' })
        }
      }
      if (!alive) return
      setItems(loaded)
      setLoading(false)
    }
    void load()
    return () => {
      alive = false
    }
  }, [paths])

  const active = items.find((item) => item.rel === activeRel) ?? items[0]

  const after = useMemo(() => {
    if (!active || active.status === 'error') return ''
    const text = purpose.trim()
    if (!text) return ''
    try {
      return appendReuseRecord(active.before, { date, purpose: text })
    } catch {
      return ''
    }
  }, [active, purpose, date])

  const apply = async (): Promise<void> => {
    const text = purpose.trim()
    if (!text) {
      setError('请先填写本次复用的用途')
      return
    }
    setApplying(true)
    setError(null)
    if (!(await useDocStore.getState().flushAll())) {
      setError('有笔记未能保存，已暂停复用回填')
      setApplying(false)
      return
    }
    const savedRels: string[] = []
    const next: Item[] = []
    for (const item of items) {
      if (item.status === 'error') {
        next.push(item)
        continue
      }
      try {
        const data = await api.file.read(item.rel)
        const updated = appendReuseRecord(data.content, { date, purpose: text })
        if (updated === data.content) {
          next.push({ ...item, before: data.content, mtime: data.mtime, status: 'skipped' })
          continue
        }
        const result = await api.file.write(item.rel, updated, data.mtime)
        if (result.status === 'conflict') {
          next.push({ ...item, before: data.content, mtime: data.mtime, status: 'conflict' })
          continue
        }
        await useDocStore
          .getState()
          .refreshBufferFromDisk(item.rel)
          .catch(() => undefined)
        savedRels.push(item.rel)
        next.push({ ...item, before: data.content, mtime: result.mtime, status: 'saved' })
      } catch {
        next.push({ ...item, status: 'error' })
      }
    }
    setItems(next)
    if (savedRels.length > 0) {
      void api.events.append({
        type: 'reuse',
        input: text,
        output: savedRels.join('、'),
        sources: savedRels
      })
    }
    setDone(true)
    setApplying(false)
  }

  return (
    <div className="capture-mask">
      <div className="capture-card reuse-card" role="dialog" aria-modal="true">
        <div className="ai-key-title">复用这些笔记</div>
        <input
          className="ai-input"
          placeholder="本次复用的用途，例如：回答 Redis 排行榜选型"
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
          disabled={done || applying}
        />
        <div className="op-hint">
          确认后会在每篇笔记的「复用记录」里追加一行（{date} ｜ 用于：用途），不改动正文。
        </div>
        {loading ? (
          <div className="panel-empty">正在读取笔记…</div>
        ) : items.length === 0 ? (
          <div className="panel-empty">没有可复用的笔记</div>
        ) : done ? (
          <div className="reuse-done-list">
            {items.map((item) => (
              <div key={item.rel} className={`reuse-done-item ${item.status}`}>
                <span className="reuse-done-path">{item.rel}</span>
                <span className="reuse-done-status">{STATUS_TEXT[item.status]}</span>
              </div>
            ))}
          </div>
        ) : (
          <>
            {items.length > 1 && (
              <select
                className="ai-input"
                value={active?.rel ?? ''}
                onChange={(event) => setActiveRel(event.target.value)}
              >
                {items.map((item) => (
                  <option key={item.rel} value={item.rel}>
                    {item.rel}
                  </option>
                ))}
              </select>
            )}
            {active && (
              <div className="reuse-compare">
                <div className="reuse-col">
                  <div className="reuse-col-title">原文{items.length === 1 ? `：${active.rel}` : ''}</div>
                  <pre className="reuse-pre">{active.before}</pre>
                </div>
                <div className="reuse-col">
                  <div className="reuse-col-title">回填后</div>
                  <pre className="reuse-pre">
                    {after || '填写用途后显示回填预览'}
                  </pre>
                </div>
              </div>
            )}
          </>
        )}
        {error && <div className="ai-error">{error}</div>}
        <div className="capture-actions">
          {done ? (
            <button onClick={onClose}>完成</button>
          ) : (
            <>
              <button onClick={onClose} disabled={applying}>
                取消
              </button>
              <button onClick={() => void apply()} disabled={applying || loading || !purpose.trim()}>
                {applying ? '回填中…' : '确认回填'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
