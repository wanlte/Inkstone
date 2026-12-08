import { useEffect, useMemo, useRef, useState } from 'react'
import type { LinkGraph } from '@shared/types'
import { api } from '../../api'
import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'
import { useLinkStore } from '../../stores/linkStore'
import { useUiStore } from '../../stores/uiStore'
import { mountForceGraph, type ForceGraphHandle } from '../graph/force-graph'

interface MiniData {
  graph: LinkGraph
  ghostPaths: Set<string>
  highlightPaths: Set<string>
}

export function LinkSuggestPanel(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const indexRev = useDocStore((s) => s.indexRev)
  const status = useAiStore((s) => s.status)
  const local = useLinkStore((s) => s.local)
  const aiLoading = useLinkStore((s) => s.aiLoading)
  const aiError = useLinkStore((s) => s.aiError)
  const aiAnalyzed = useLinkStore((s) => s.aiAnalyzed)
  const aiRelated = useLinkStore((s) => s.aiRelated)
  const setDrawerTab = useUiStore((s) => s.setDrawerTab)
  const theme = useUiStore((s) => s.theme)

  const [baseGraph, setBaseGraph] = useState<LinkGraph | null>(null)
  const miniWrapRef = useRef<HTMLDivElement>(null)
  const miniCanvasRef = useRef<HTMLCanvasElement>(null)
  const miniHandleRef = useRef<ForceGraphHandle | null>(null)
  const mountedDataRef = useRef<LinkGraph | null>(null)

  useEffect(() => {
    void useAiStore.getState().init()
  }, [])

  useEffect(() => {
    useLinkStore.getState().reset()
    useLinkStore.getState().refreshLocal()
  }, [path])

  useEffect(() => {
    useLinkStore.getState().refreshLocal()
  }, [indexRev])

  useEffect(() => {
    let cancelled = false
    setBaseGraph(null)
    if (!path) return
    api.links
      .graph(path, 1)
      .then((data) => {
        if (!cancelled) setBaseGraph(data)
      })
      .catch(() => {
        if (!cancelled) setBaseGraph(null)
      })
    return () => {
      cancelled = true
    }
  }, [path, indexRev])

  const mini = useMemo<MiniData | null>(() => {
    if (!baseGraph || !path) return null
    const nodes = [...baseGraph.nodes]
    const edges = [...baseGraph.edges]
    const nodeSet = new Set(nodes.map((node) => node.path))
    const ghostPaths = new Set<string>()
    const highlightPaths = new Set<string>()
    const targets = [
      ...local.map((item) => ({ path: item.path, title: item.title })),
      ...aiRelated.map((item) => ({ path: item.path, title: item.title }))
    ]
    for (const target of targets) {
      if (target.path === path) continue
      if (nodeSet.has(target.path)) {
        highlightPaths.add(target.path)
        continue
      }
      nodeSet.add(target.path)
      ghostPaths.add(target.path)
      nodes.push({ path: target.path, title: target.title })
      edges.push({ source: path, target: target.path })
    }
    return { graph: { nodes, edges }, ghostPaths, highlightPaths }
  }, [baseGraph, local, aiRelated, path])

  const miniRef = useRef<MiniData | null>(mini)
  miniRef.current = mini

  useEffect(() => {
    const wrap = miniWrapRef.current
    const canvas = miniCanvasRef.current
    const current = miniRef.current
    if (!current || !wrap || !canvas) return
    const handle = mountForceGraph(wrap, canvas, current.graph, {
      labelMode: 'hover',
      zoomable: false,
      centerPath: path,
      ghostPaths: current.ghostPaths,
      highlightPaths: current.highlightPaths,
      onNodeClick: (target) => {
        if (target !== useDocStore.getState().path) void useDocStore.getState().openFile(target)
      }
    })
    miniHandleRef.current = handle
    mountedDataRef.current = current.graph
    return () => {
      miniHandleRef.current = null
      mountedDataRef.current = null
      handle.destroy()
    }
  }, [path, baseGraph, theme])

  useEffect(() => {
    if (!mini || !miniHandleRef.current || mountedDataRef.current === mini.graph) return
    miniHandleRef.current.setData(mini.graph, {
      ghostPaths: mini.ghostPaths,
      highlightPaths: mini.highlightPaths,
      centerPath: path
    })
    mountedDataRef.current = mini.graph
  }, [mini, path])

  if (!path) {
    return <div className="panel-empty">打开一篇笔记后给出链接建议。</div>
  }

  const hasKey = Boolean(status?.hasKey)

  return (
    <div className="link-suggest">
      <div className="link-suggest-section">
        <div className="panel-title">关系图</div>
        <div className="link-mini-graph" ref={miniWrapRef}>
          <canvas ref={miniCanvasRef} className="link-mini-graph-canvas" />
          {!baseGraph && <div className="link-mini-graph-empty">加载中…</div>}
        </div>
        <div className="link-mini-graph-hint">虚线为建议目标 · 点击节点打开笔记</div>
      </div>

      <div className="link-suggest-section">
        <div className="panel-title">该链未链{local.length > 0 ? `（${local.length}）` : ''}</div>
        {local.length === 0 && (
          <div className="panel-empty">正文里没有提到其他笔记的标题。</div>
        )}
        {local.map((item) => (
          <div className="link-item" key={`${item.path}\u0000${item.index}`}>
            <div className="link-item-main">
              <div className="link-item-title">《{item.title}》</div>
              <div className="link-item-snippet">{item.snippet}</div>
            </div>
            <button onClick={() => useLinkStore.getState().insertMention(item)}>插入链接</button>
          </div>
        ))}
      </div>

      <div className="link-suggest-section">
        <div className="panel-title">AI 相关推荐</div>
        {!hasKey && (
          <div className="link-ai-hint">
            <span>配置 DeepSeek API Key 后可获得语义推荐。</span>
            <button onClick={() => setDrawerTab('ai')}>去配置</button>
          </div>
        )}
        {hasKey && (
          <div className="link-ai-actions">
            <button
              disabled={aiLoading}
              onClick={() => void useLinkStore.getState().analyzeAi()}
            >
              {aiLoading ? '分析中…' : 'AI 分析'}
            </button>
          </div>
        )}
        {aiError && <div className="ai-error">{aiError}</div>}
        {aiAnalyzed && !aiError && aiRelated.length === 0 && (
          <div className="panel-empty">AI 没有找到合适的相关笔记。</div>
        )}
        {aiRelated.map((item) => (
          <div className="link-item" key={item.path}>
            <div className="link-item-main">
              <div className="link-item-title">《{item.title}》</div>
              <div className="link-item-snippet">{item.reason || 'AI 推荐的相关笔记'}</div>
            </div>
            <button onClick={() => useLinkStore.getState().insertRelated(item)}>加入相关</button>
          </div>
        ))}
      </div>
    </div>
  )
}
