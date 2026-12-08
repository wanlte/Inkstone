import { useCallback, useEffect, useRef, useState } from 'react'
import type { LinkGraph } from '@shared/types'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import { mountForceGraph, type ForceGraphHandle } from './force-graph'

export function GraphView(): React.JSX.Element {
  const activePath = useDocStore((s) => s.path)
  const indexRev = useDocStore((s) => s.indexRev)
  const theme = useUiStore((s) => s.theme)
  const [graph, setGraph] = useState<LinkGraph | null>(null)
  const [error, setError] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const handleRef = useRef<ForceGraphHandle | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try {
      const data = await api.links.fullGraph()
      setGraph(data)
      setError(null)
    } catch (err) {
      setError(`加载图谱失败：${String(err)}`)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, indexRev])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!graph || graph.nodes.length === 0 || !wrap || !canvas) return
    const handle = mountForceGraph(wrap, canvas, graph, {
      labelMode: 'auto',
      zoomable: true,
      onNodeClick: (path) => void useDocStore.getState().openFile(path)
    })
    handleRef.current = handle
    return () => {
      handleRef.current = null
      handle.destroy()
    }
  }, [graph, theme])

  const empty = graph !== null && graph.nodes.length === 0

  return (
    <div className="graph-view">
      <div className="graph-view-toolbar">
        <span className="graph-view-title">全库知识图谱</span>
        <span className="graph-view-count">
          {graph ? `${graph.nodes.length} 篇笔记 · ${graph.edges.length} 条链接` : '加载中…'}
        </span>
        {graph && graph.nodes.length > 1500 && (
          <span className="graph-view-warn">节点较多，交互可能变慢</span>
        )}
        <span className="spacer" />
        <button
          disabled={!activePath}
          onClick={() => {
            if (activePath) handleRef.current?.centerOn(activePath)
          }}
        >
          当前笔记居中
        </button>
        <button onClick={() => void load()}>刷新</button>
      </div>
      {error && <div className="graph-view-error">{error}</div>}
      <div className="graph-view-stage" ref={wrapRef}>
        <canvas ref={canvasRef} className="graph-view-canvas" />
        {graph === null && !error && <div className="graph-view-empty">正在加载图谱…</div>}
        {empty && (
          <div className="graph-view-empty">
            知识库里还没有笔记。在左侧新建或导入 .md 文件后，这里会显示全部笔记与链接。
          </div>
        )}
      </div>
      <div className="graph-view-hint">
        拖拽节点调整位置 · 滚轮缩放 · 拖拽空白平移 · 双击空白复位 · 点击节点打开笔记
      </div>
    </div>
  )
}
