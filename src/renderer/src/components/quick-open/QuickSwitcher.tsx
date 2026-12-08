import { useEffect, useMemo, useRef, useState } from 'react'
import { filterTitles } from '@shared/title-filter'
import { getTitlesSync, refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'

interface Props {
  onClose: () => void
}

export function QuickSwitcher({ onClose }: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [version, setVersion] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void refreshTitles().then(() => setVersion((value) => value + 1))
    inputRef.current?.focus()
  }, [])

  const results = useMemo(() => filterTitles(getTitlesSync(), query), [query, version])

  useEffect(() => {
    setActive(0)
  }, [query])

  useEffect(() => {
    const item = listRef.current?.children[active] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }, [active, results.length])

  const open = (path: string): void => {
    void useDocStore.getState().openFile(path)
    onClose()
  }

  return (
    <div className="quick-open-mask" onMouseDown={onClose}>
      <div className="quick-open" onMouseDown={(event) => event.stopPropagation()}>
        <input
          ref={inputRef}
          className="quick-open-input"
          placeholder="输入笔记名快速跳转…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((index) => Math.min(index + 1, Math.max(results.length - 1, 0)))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((index) => Math.max(index - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              const hit = results[active]
              if (hit) open(hit.path)
            }
          }}
        />
        <div className="quick-open-list" ref={listRef}>
          {results.length === 0 && <div className="quick-open-empty">没有匹配的笔记</div>}
          {results.map((entry, index) => (
            <div
              key={entry.path}
              className={`quick-open-item ${index === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => {
                event.preventDefault()
                open(entry.path)
              }}
            >
              <span className="quick-open-name">{entry.name}</span>
              <span className="quick-open-path">{entry.path}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
