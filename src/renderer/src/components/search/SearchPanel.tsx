import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AiSynthesisResult, SearchHit, SynthesisKind } from '@shared/types'
import { isManagedFile } from '@shared/app-files'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { useAiStore } from '../../stores/aiStore'
import { SynthesisDialog } from './SynthesisDialog'
import { ReuseDialog } from '../reuse/ReuseDialog'

const SEARCH_DEBOUNCE_MS = 200
const MAX_SYNTHESIS_NOTES = 8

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
  const [selected, setSelected] = useState<string[]>([])
  const [kind, setKind] = useState<SynthesisKind>('summary')
  const [synthesizing, setSynthesizing] = useState(false)
  const [synthError, setSynthError] = useState('')
  const [synthesis, setSynthesis] = useState<AiSynthesisResult | null>(null)
  const [reusePaths, setReusePaths] = useState<string[] | null>(null)
  const scopeDir = useAiStore((s) => s.scopeDir)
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

  const toggle = (path: string): void => {
    setSelected((current) => {
      if (current.includes(path)) return current.filter((item) => item !== path)
      if (current.length >= MAX_SYNTHESIS_NOTES) return current
      return [...current, path]
    })
  }

  const synthesize = async (): Promise<void> => {
    if (selected.length === 0) return
    setSynthesizing(true)
    setSynthError('')
    try {
      const result = await api.ai.synthesize({
        paths: selected,
        query: query.trim(),
        kind
      })
      setSynthesis(result)
    } catch (error) {
      setSynthError(error instanceof Error ? error.message : '生成失败')
    } finally {
      setSynthesizing(false)
    }
  }

  return (
    <div className="search-panel">
      <input
        autoFocus
        className="search-input"
        placeholder="全文搜索…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {selected.length > 0 && (
        <div className="search-selection-bar">
          <span className="search-selection-count">
            已选 {selected.length}/{MAX_SYNTHESIS_NOTES}
          </span>
          <select
            className="search-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as SynthesisKind)}
            disabled={synthesizing}
          >
            <option value="summary">综述</option>
            <option value="interview">面试卡</option>
          </select>
          <button onClick={() => void synthesize()} disabled={synthesizing}>
            {synthesizing ? '生成中…' : kind === 'summary' ? 'AI 生成综述' : 'AI 生成面试卡'}
          </button>
          <button onClick={() => setSelected([])} disabled={synthesizing}>
            清空
          </button>
        </div>
      )}
      {synthError && <div className="ai-error">{synthError}</div>}
      {query.trim() !== '' && (
        <div className="search-results">
          {hits.length === 0 ? (
            <div className="panel-empty">{searching ? '搜索中…' : '没有匹配的笔记'}</div>
          ) : (
            hits.map((hit) => {
              const managed = isManagedFile(hit.path)
              const checked = selected.includes(hit.path)
              return (
                <div
                  key={hit.path}
                  className={`search-hit ${checked ? 'selected' : ''} ${managed ? 'managed' : ''}`}
                  onClick={() => void useDocStore.getState().openFile(hit.path, hit.line)}
                >
                  {!managed && (
                    <input
                      type="checkbox"
                      className="search-hit-check"
                      checked={checked}
                      disabled={!checked && selected.length >= MAX_SYNTHESIS_NOTES}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => toggle(hit.path)}
                    />
                  )}
                  <div className="search-hit-body">
                    <div className="search-hit-title">{hit.title}</div>
                    <div className="search-hit-path">{hit.path}</div>
                    {hit.snippet && (
                      <div className="search-hit-snippet">{renderSnippet(hit)}</div>
                    )}
                  </div>
                  <button
                    className="search-hit-reuse"
                    title="记入复用记录"
                    onClick={(event) => {
                      event.stopPropagation()
                      setReusePaths([hit.path])
                    }}
                  >
                    复用
                  </button>
                </div>
              )
            })
          )}
        </div>
      )}
      {synthesis && (
        <SynthesisDialog
          result={synthesis}
          dir={scopeDir}
          onClose={() => setSynthesis(null)}
        />
      )}
      {reusePaths && <ReuseDialog paths={reusePaths} onClose={() => setReusePaths(null)} />}
    </div>
  )
}
