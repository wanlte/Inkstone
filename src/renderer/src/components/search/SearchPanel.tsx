import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SearchHit } from '@shared/types'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'

const SEARCH_DEBOUNCE_MS = 200

function renderSnippet(hit: SearchHit): ReactNode {
  const { snippet, term } = hit
  if (!snippet) return null
  if (!term) return snippet
  const index = snippet.toLowerCase().indexOf(term.toLowerCase())
  if (index < 0) return snippet
  return (
    <>
      {snippet.slice(0, index)}
      <mark>{snippet.slice(index, index + term.length)}</mark>
      {snippet.slice(index + term.length)}
    </>
  )
}

export function SearchPanel(): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const seqRef = useRef(0)

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setHits([])
      setSearching(false)
      return
    }
    const seq = ++seqRef.current
    setSearching(true)
    const timer = setTimeout(() => {
      void api.search
        .query(trimmed)
        .then((result) => {
          if (seq !== seqRef.current) return
          setHits(result)
        })
        .catch(() => {
          if (seq === seqRef.current) setHits([])
        })
        .finally(() => {
          if (seq === seqRef.current) setSearching(false)
        })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])

  return (
    <div className="search-panel">
      <input
        autoFocus
        className="search-input"
        placeholder="全文搜索…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {query.trim() !== '' && (
        <div className="search-results">
          {hits.length === 0 ? (
            <div className="panel-empty">{searching ? '搜索中…' : '没有匹配的笔记'}</div>
          ) : (
            hits.map((hit) => (
              <div
                key={hit.path}
                className="search-hit"
                onClick={() => void useDocStore.getState().openFile(hit.path, hit.line)}
              >
                <div className="search-hit-title">{hit.title}</div>
                <div className="search-hit-path">{hit.path}</div>
                {hit.snippet && <div className="search-hit-snippet">{renderSnippet(hit)}</div>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
