import { useEffect, useRef, useState } from 'react'
import type { LinkGraph } from '@shared/types'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'

interface SimNode {
  path: string
  title: string
  x: number
  y: number
  vx: number
  vy: number
  degree: number
  isCenter: boolean
}

const LABEL_FONT = '11px system-ui, "Microsoft YaHei", sans-serif'
const REPULSION = 900
const SPRING_LENGTH = 90

function nodeRadius(node: SimNode): number {
  return 4 + Math.min(6, node.degree * 1.5) + (node.isCenter ? 2.5 : 0)
}

export function GraphPanel(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const indexRev = useDocStore((s) => s.indexRev)
  const theme = useUiStore((s) => s.theme)
  const [graph, setGraph] = useState<LinkGraph | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    setGraph(null)
    setError(null)
    if (!path) return
    api.links
      .graph(path, 1)
      .then((data) => {
        if (!cancelled) setGraph(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [path, indexRev])

  useEffect(() => {
    if (!graph || !path) return
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const styles = getComputedStyle(document.documentElement)
    const readVar = (name: string, fallback: string): string =>
      styles.getPropertyValue(name).trim() || fallback
    const palette = {
      edge: readVar('--muted', '#6e7781'),
      label: readVar('--snippet', '#3f4a56'),
      accent: readVar('--accent', '#3b6ea8'),
      node: readVar('--muted', '#9aa4ad')
    }

    const dpr = window.devicePixelRatio || 1
    const degree = new Map<string, number>()
    for (const edge of graph.edges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
    }

    let width = 0
    let height = 0
    let alpha = 1
    let raf: number | null = null
    let hovered = -1
    let nodes: SimNode[] = []
    const nodeIndex = new Map<string, number>()

    const initNodes = (): void => {
      const cx = width / 2
      const cy = height / 2
      const radius = Math.min(width, height) * 0.3
      nodes = graph.nodes.map((node, i) => {
        const angle = (i / Math.max(graph.nodes.length, 1)) * Math.PI * 2
        return {
          path: node.path,
          title: node.title,
          x: i === 0 ? cx : cx + Math.cos(angle) * radius,
          y: i === 0 ? cy : cy + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
          degree: degree.get(node.path) ?? 0,
          isCenter: node.path === path
        }
      })
      nodeIndex.clear()
      nodes.forEach((node, i) => nodeIndex.set(node.path, i))
      alpha = 1
    }

    const simulate = (steps: number): void => {
      const cx = width / 2
      const cy = height / 2
      const springs = graph.edges
        .map((edge) => ({ s: nodeIndex.get(edge.source), t: nodeIndex.get(edge.target) }))
        .filter((edge): edge is { s: number; t: number } => edge.s !== undefined && edge.t !== undefined)

      for (let step = 0; step < steps; step++) {
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            let dx = nodes[i].x - nodes[j].x
            let dy = nodes[i].y - nodes[j].y
            let dist2 = dx * dx + dy * dy
            if (dist2 < 1) {
              dx = (Math.random() - 0.5) * 2
              dy = (Math.random() - 0.5) * 2
              dist2 = 1
            }
            const dist = Math.sqrt(dist2)
            const force = (REPULSION * alpha) / dist2
            const fx = (dx / dist) * force
            const fy = (dy / dist) * force
            nodes[i].vx += fx
            nodes[i].vy += fy
            nodes[j].vx -= fx
            nodes[j].vy -= fy
          }
        }

        for (const { s, t } of springs) {
          const a = nodes[s]
          const b = nodes[t]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const force = ((dist - SPRING_LENGTH) / dist) * 0.02 * alpha
          const fx = dx * force
          const fy = dy * force
          a.vx += fx
          a.vy += fy
          b.vx -= fx
          b.vy -= fy
        }

        for (const node of nodes) {
          node.vx += (cx - node.x) * 0.002 * alpha
          node.vy += (cy - node.y) * 0.002 * alpha
          node.vx *= 0.85
          node.vy *= 0.85
          node.x = Math.min(Math.max(node.x + node.vx, 16), width - 16)
          node.y = Math.min(Math.max(node.y + node.vy, 16), height - 16)
        }
        alpha *= 0.985
      }
    }

    const draw = (): void => {
      ctx.clearRect(0, 0, width, height)
      ctx.strokeStyle = palette.edge
      ctx.lineWidth = 1
      ctx.globalAlpha = 0.35
      for (const edge of graph.edges) {
        const s = nodeIndex.get(edge.source)
        const t = nodeIndex.get(edge.target)
        if (s === undefined || t === undefined) continue
        ctx.beginPath()
        ctx.moveTo(nodes[s].x, nodes[s].y)
        ctx.lineTo(nodes[t].x, nodes[t].y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1

      ctx.font = LABEL_FONT
      ctx.textAlign = 'center'
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]
        const r = nodeRadius(node)
        ctx.beginPath()
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2)
        ctx.fillStyle = node.isCenter || i === hovered ? palette.accent : palette.node
        ctx.fill()
        ctx.fillStyle = palette.label
        const label = node.title.length > 10 ? `${node.title.slice(0, 10)}…` : node.title
        ctx.fillText(label, node.x, node.y + r + 12)
      }
    }

    const hitTest = (x: number, y: number): number => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const dx = x - nodes[i].x
        const dy = y - nodes[i].y
        const r = nodeRadius(nodes[i]) + 6
        if (dx * dx + dy * dy <= r * r) return i
      }
      return -1
    }

    const resize = (): void => {
      const rect = wrap.getBoundingClientRect()
      width = Math.max(rect.width, 120)
      height = Math.max(rect.height, 120)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      initNodes()
      simulate(220)
      draw()
    }

    const onMouseMove = (event: MouseEvent): void => {
      const rect = canvas.getBoundingClientRect()
      hovered = hitTest(event.clientX - rect.left, event.clientY - rect.top)
      canvas.style.cursor = hovered >= 0 && nodes[hovered].path !== path ? 'pointer' : 'default'
      draw()
    }

    const onClick = (event: MouseEvent): void => {
      const rect = canvas.getBoundingClientRect()
      const index = hitTest(event.clientX - rect.left, event.clientY - rect.top)
      if (index < 0) return
      const target = nodes[index]
      if (target.path !== path) void useDocStore.getState().openFile(target.path)
    }

    const tick = (): void => {
      simulate(1)
      draw()
      if (alpha > 0.05) raf = requestAnimationFrame(tick)
    }

    const observer = new ResizeObserver(() => resize())
    observer.observe(wrap)
    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('click', onClick)
    resize()
    tick()

    return () => {
      observer.disconnect()
      canvas.removeEventListener('mousemove', onMouseMove)
      canvas.removeEventListener('click', onClick)
      if (raf !== null) cancelAnimationFrame(raf)
    }
  }, [graph, path, theme])

  const neighborCount = graph ? graph.nodes.length - 1 : 0

  return (
    <div className="graph-panel">
      <div className="panel-title">
        关系图谱{graph && neighborCount > 0 ? `（${neighborCount} 篇关联）` : ''}
      </div>
      {!path && <div className="panel-empty">打开一篇笔记后显示关系图谱。</div>}
      {path && error && <div className="ai-error">{error}</div>}
      {path && !error && !graph && <div className="panel-empty">加载中…</div>}
      {path && graph && neighborCount <= 0 && (
        <div className="panel-empty">这篇笔记还没有互相链接的笔记。</div>
      )}
      {path && graph && neighborCount > 0 && (
        <div className="graph-canvas-wrap" ref={wrapRef}>
          <canvas ref={canvasRef} className="graph-canvas" />
        </div>
      )}
    </div>
  )
}
