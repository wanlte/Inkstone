import { useEffect, useState } from 'react'
import type { Backlink } from '@shared/types'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'

export function BacklinksPanel(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const indexRev = useDocStore((s) => s.indexRev)
  const [items, setItems] = useState<Backlink[]>([])

  useEffect(() => {
    if (!path) {
      setItems([])
      return
    }
    let cancelled = false
    api.links
      .backlinks(path)
      .then((result) => {
        if (!cancelled) setItems(result)
      })
      .catch(() => {
        if (!cancelled) setItems([])
      })
    return () => {
      cancelled = true
    }
  }, [path, indexRev])

  if (!path) {
    return <div className="backlinks-panel"><div className="panel-empty">打开一篇笔记后显示反向链接</div></div>
  }

  return (
    <div className="backlinks-panel">
      <div className="panel-title">反向链接{items.length > 0 ? ` (${items.length})` : ''}</div>
      {items.length === 0 ? (
        <div className="panel-empty">还没有笔记链接到这里</div>
      ) : (
        items.map((item, index) => (
          <div
            key={`${item.sourcePath}:${item.line}:${index}`}
            className="backlink-item"
            title={item.raw}
            onClick={() => void useDocStore.getState().openFile(item.sourcePath, item.line)}
          >
            <div className="backlink-source">
              {item.sourceTitle}
              <span className="backlink-line">第 {item.line} 行</span>
            </div>
            <div className="backlink-context">{item.context}</div>
          </div>
        ))
      )}
    </div>
  )
}
