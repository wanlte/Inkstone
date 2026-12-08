import type { LinkGraph } from '@shared/types'

export interface ForceGraphOptions {
  onNodeClick?: (path: string) => void
  labelMode?: 'auto' | 'always' | 'hover'
  zoomable?: boolean
  centerPath?: string | null
  highlightPaths?: Set<string>
  ghostPaths?: Set<string>
}

export interface ForceGraphHandle {
  destroy(): void
  setData(data: LinkGraph, options?: Partial<ForceGraphOptions>): void
  centerOn(path: string): void
}

interface SimNode {
  path: string
  title: string
  x: number
  y: number
  vx: number
  vy: number
  degree: number
}

interface SimEdge {
  s: number
  t: number
  ghost: boolean
}

interface Palette {
  edge: string
  label: string
  accent: string
  node: string
}

const REPEL = 900
const SPRING_LEN = 90
const EXACT_LIMIT = 600
const GRID_CELL = 80
const MIN_SCALE = 0.2
const MAX_SCALE = 3
const LABEL_FONT = '11px system-ui, "Microsoft YaHei", sans-serif'

function readPalette(): Palette {
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string): string =>
    styles.getPropertyValue(name).trim() || fallback
  return {
    edge: read('--muted', '#6e7781'),
    label: read('--snippet', '#3f4a56'),
    accent: read('--accent', '#3b6ea8'),
    node: read('--muted', '#9aa4ad')
  }
}

export function mountForceGraph(
  container: HTMLElement,
  canvas: HTMLCanvasElement,
  data: LinkGraph,
  initialOptions: ForceGraphOptions = {}
): ForceGraphHandle {
  const ctx2d = canvas.getContext('2d')
  if (!ctx2d) throw new Error('无法创建 2D 画布上下文')
  const ctx = ctx2d
  let options: ForceGraphOptions = { ...initialOptions }
  let palette = readPalette()

  const dpr = window.devicePixelRatio || 1
  let width = 0
  let height = 0
  let nodes: SimNode[] = []
  let edges: SimEdge[] = []
  const nodeIndex = new Map<string, number>()
  let alpha = 1
  let raf: number | null = null
  let hovered = -1
  let hoverNeighbors = new Set<number>()
  let dragIndex = -1
  let dragMoved = false
  const dragOffset = { dx: 0, dy: 0 }
  let destroyed = false

  const viewport = { scale: 1, x: 0, y: 0 }
  let panning = false
  let moved = false
  const panStart = { px: 0, py: 0, ox: 0, oy: 0 }
  const downAt = { x: 0, y: 0 }

  const isGhost = (path: string): boolean => Boolean(options.ghostPaths?.has(path))
  const isHighlighted = (path: string): boolean => Boolean(options.highlightPaths?.has(path))

  function measure(): void {
    const rect = container.getBoundingClientRect()
    width = Math.max(rect.width, 120)
    height = Math.max(rect.height, 120)
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
  }

  function nodeRadius(node: SimNode): number {
    const base = nodes.length > EXACT_LIMIT ? 3 : 4
    return base + Math.min(6, node.degree * 1.5) + (node.path === options.centerPath ? 2 : 0)
  }

  function buildGraph(): void {
    dragIndex = -1
    const previous = new Map(nodes.map((node) => [node.path, node]))
    const degree = new Map<string, number>()
    for (const edge of data.edges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
    }

    const cx = width / 2
    const cy = height / 2
    const radius = Math.min(width, height) * 0.32
    nodes = data.nodes.map((node, i) => {
      const old = previous.get(node.path)
      const angle = (i / Math.max(data.nodes.length, 1)) * Math.PI * 2
      return {
        path: node.path,
        title: node.title,
        x: old?.x ?? cx + Math.cos(angle) * radius,
        y: old?.y ?? cy + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        degree: degree.get(node.path) ?? 0
      }
    })

    nodeIndex.clear()
    nodes.forEach((node, i) => nodeIndex.set(node.path, i))

    const seen = new Set<string>()
    edges = []
    for (const edge of data.edges) {
      const s = nodeIndex.get(edge.source)
      const t = nodeIndex.get(edge.target)
      if (s === undefined || t === undefined || s === t) continue
      const key = s < t ? `${s},${t}` : `${t},${s}`
      if (seen.has(key)) continue
      seen.add(key)
      edges.push({
        s,
        t,
        ghost: isGhost(edge.source) || isGhost(edge.target)
      })
    }
  }

  function repelExact(n: number): void {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = nodes[i].x - nodes[j].x
        let dy = nodes[i].y - nodes[j].y
        let dist2 = dx * dx + dy * dy
        if (dist2 < 1) {
          dx = (Math.random() - 0.5) * 2
          dy = (Math.random() - 0.5) * 2
          dist2 = 1
        }
        const dist = Math.sqrt(dist2)
        const force = (REPEL * alpha) / dist2
        const fx = (dx / dist) * force
        const fy = (dy / dist) * force
        nodes[i].vx += fx
        nodes[i].vy += fy
        nodes[j].vx -= fx
        nodes[j].vy -= fy
      }
    }
  }

  function repelGrid(n: number): void {
    const grid = new Map<string, number[]>()
    for (let i = 0; i < n; i++) {
      const key = `${Math.floor(nodes[i].x / GRID_CELL)},${Math.floor(nodes[i].y / GRID_CELL)}`
      const cell = grid.get(key)
      if (cell) cell.push(i)
      else grid.set(key, [i])
    }

    for (let i = 0; i < n; i++) {
      const gx = Math.floor(nodes[i].x / GRID_CELL)
      const gy = Math.floor(nodes[i].y / GRID_CELL)
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const cell = grid.get(`${gx + ox},${gy + oy}`)
          if (!cell) continue
          for (const j of cell) {
            if (j <= i) continue
            let dx = nodes[i].x - nodes[j].x
            let dy = nodes[i].y - nodes[j].y
            let dist2 = dx * dx + dy * dy
            if (dist2 < 1) {
              dx = (Math.random() - 0.5) * 2
              dy = (Math.random() - 0.5) * 2
              dist2 = 1
            }
            const dist = Math.sqrt(dist2)
            const force = (REPEL * alpha) / dist2
            const fx = (dx / dist) * force
            const fy = (dy / dist) * force
            nodes[i].vx += fx
            nodes[i].vy += fy
            nodes[j].vx -= fx
            nodes[j].vy -= fy
          }
        }
      }
    }
  }

  function simulateStep(): void {
    const n = nodes.length
    const cx = width / 2
    const cy = height / 2

    if (n <= EXACT_LIMIT) repelExact(n)
    else repelGrid(n)

    for (const edge of edges) {
      const a = nodes[edge.s]
      const b = nodes[edge.t]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.sqrt(dx * dx + dy * dy) || 1
      const force = ((dist - SPRING_LEN) / dist) * 0.02 * alpha
      const fx = dx * force
      const fy = dy * force
      a.vx += fx
      a.vy += fy
      b.vx -= fx
      b.vy -= fy
    }

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (i === dragIndex) {
        node.vx = 0
        node.vy = 0
        continue
      }
      node.vx += (cx - node.x) * 0.002 * alpha
      node.vy += (cy - node.y) * 0.002 * alpha
      node.vx *= 0.85
      node.vy *= 0.85
      node.x = Math.min(Math.max(node.x + node.vx, 16), width - 16)
      node.y = Math.min(Math.max(node.y + node.vy, 16), height - 16)
    }

    alpha *= n > 1500 ? 0.96 : 0.985
  }

  function computeHoverNeighbors(index: number): Set<number> {
    const set = new Set<number>()
    if (index < 0) return set
    for (const edge of edges) {
      if (edge.s === index) set.add(edge.t)
      else if (edge.t === index) set.add(edge.s)
    }
    return set
  }

  function draw(): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.translate(viewport.x, viewport.y)
    ctx.scale(viewport.scale, viewport.scale)

    const hasHover = hovered >= 0
    const lineWidth = 1 / viewport.scale

    for (const edge of edges) {
      const a = nodes[edge.s]
      const b = nodes[edge.t]
      const active = hasHover && (edge.s === hovered || edge.t === hovered)
      ctx.beginPath()
      ctx.setLineDash(edge.ghost ? [4 / viewport.scale, 3 / viewport.scale] : [])
      ctx.strokeStyle = active ? palette.accent : palette.edge
      ctx.globalAlpha = hasHover ? (active ? 0.9 : 0.12) : edge.ghost ? 0.55 : 0.35
      ctx.lineWidth = active ? lineWidth * 1.6 : lineWidth
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1

    ctx.font = `${LABEL_FONT.replace('11px', `${11 / viewport.scale}px`)}`
    ctx.textAlign = 'center'

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      const r = nodeRadius(node)
      const isCenter = node.path === options.centerPath
      const highlighted = isHighlighted(node.path)
      const ghost = isGhost(node.path)
      const dim = hasHover && i !== hovered && !hoverNeighbors.has(i)

      ctx.globalAlpha = dim ? 0.25 : 1
      ctx.beginPath()
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2)
      if (ghost) {
        ctx.fillStyle = 'transparent'
        ctx.strokeStyle = palette.accent
        ctx.lineWidth = 1.6 / viewport.scale
        ctx.stroke()
      } else {
        ctx.fillStyle = isCenter || i === hovered ? palette.accent : palette.node
        ctx.fill()
        if (highlighted) {
          ctx.strokeStyle = palette.accent
          ctx.lineWidth = 1.6 / viewport.scale
          ctx.stroke()
        }
      }

      const showLabel =
        options.labelMode === 'always' ||
        (options.labelMode !== 'hover' &&
          (viewport.scale >= 0.8 || isCenter || highlighted || i === hovered)) ||
        (options.labelMode === 'hover' && i === hovered)

      if (showLabel) {
        ctx.fillStyle = palette.label
        const label = node.title.length > 10 ? `${node.title.slice(0, 10)}…` : node.title
        ctx.fillText(label, node.x, node.y + r + 12 / viewport.scale)
        if (highlighted || isCenter) {
          ctx.strokeStyle = palette.accent
          ctx.globalAlpha = 0.35
          ctx.strokeText(label, node.x, node.y + r + 12 / viewport.scale)
          ctx.globalAlpha = 1
        }
      }
    }

    ctx.restore()
  }

  function tick(): void {
    raf = null
    if (destroyed) return
    simulateStep()
    draw()
    if (alpha > 0.05) raf = requestAnimationFrame(tick)
  }

  function ensureLoop(): void {
    if (raf === null && !destroyed && alpha > 0.05) raf = requestAnimationFrame(tick)
  }

  function toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect()
    return {
      x: (clientX - rect.left - viewport.x) / viewport.scale,
      y: (clientY - rect.top - viewport.y) / viewport.scale
    }
  }

  function hitTest(clientX: number, clientY: number): number {
    const point = toWorld(clientX, clientY)
    for (let i = nodes.length - 1; i >= 0; i--) {
      const dx = point.x - nodes[i].x
      const dy = point.y - nodes[i].y
      const r = nodeRadius(nodes[i]) + 6 / viewport.scale
      if (dx * dx + dy * dy <= r * r) return i
    }
    return -1
  }

  function fitView(): void {
    if (nodes.length === 0) return
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const node of nodes) {
      minX = Math.min(minX, node.x)
      minY = Math.min(minY, node.y)
      maxX = Math.max(maxX, node.x)
      maxY = Math.max(maxY, node.y)
    }
    const bw = Math.max(maxX - minX, 40)
    const bh = Math.max(maxY - minY, 40)
    const scale = Math.min(Math.max(Math.min(width / bw, height / bh) * 0.85, MIN_SCALE), MAX_SCALE)
    viewport.scale = scale
    viewport.x = width / 2 - ((minX + maxX) / 2) * scale
    viewport.y = height / 2 - ((minY + maxY) / 2) * scale
  }

  function centerOn(path: string): void {
    const index = nodeIndex.get(path)
    if (index === undefined) return
    const node = nodes[index]
    viewport.scale = Math.max(viewport.scale, 1)
    viewport.x = width / 2 - node.x * viewport.scale
    viewport.y = height / 2 - node.y * viewport.scale
    draw()
  }

  function onPointerDown(event: PointerEvent): void {
    const index = hitTest(event.clientX, event.clientY)
    if (index >= 0) {
      const point = toWorld(event.clientX, event.clientY)
      dragIndex = index
      dragMoved = false
      dragOffset.dx = point.x - nodes[index].x
      dragOffset.dy = point.y - nodes[index].y
      downAt.x = event.clientX
      downAt.y = event.clientY
      nodes[index].vx = 0
      nodes[index].vy = 0
      hovered = index
      hoverNeighbors = computeHoverNeighbors(index)
      canvas.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
      draw()
      return
    }
    panning = true
    moved = false
    panStart.px = event.clientX
    panStart.py = event.clientY
    panStart.ox = viewport.x
    panStart.oy = viewport.y
    downAt.x = event.clientX
    downAt.y = event.clientY
    canvas.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent): void {
    if (dragIndex >= 0) {
      if (Math.abs(event.clientX - downAt.x) + Math.abs(event.clientY - downAt.y) > 4) {
        dragMoved = true
      }
      const node = nodes[dragIndex]
      const point = toWorld(event.clientX, event.clientY)
      node.x = Math.min(Math.max(point.x - dragOffset.dx, 16), width - 16)
      node.y = Math.min(Math.max(point.y - dragOffset.dy, 16), height - 16)
      node.vx = 0
      node.vy = 0
      alpha = Math.max(alpha, 0.25)
      ensureLoop()
      draw()
      return
    }

    if (panning) {
      const dx = event.clientX - panStart.px
      const dy = event.clientY - panStart.py
      if (Math.abs(event.clientX - downAt.x) + Math.abs(event.clientY - downAt.y) > 4) moved = true
      viewport.x = panStart.ox + dx
      viewport.y = panStart.oy + dy
      canvas.style.cursor = 'grabbing'
      draw()
      return
    }

    const index = hitTest(event.clientX, event.clientY)
    if (index !== hovered) {
      hovered = index
      hoverNeighbors = computeHoverNeighbors(index)
      draw()
    }
    canvas.style.cursor = index >= 0 && options.onNodeClick ? 'pointer' : 'grab'
  }

  function onPointerUp(event: PointerEvent): void {
    if (dragIndex >= 0) {
      const index = dragIndex
      const wasClick = !dragMoved
      dragIndex = -1
      canvas.releasePointerCapture(event.pointerId)
      canvas.style.cursor = 'grab'
      // 松手后停在落点，不再回弹
      alpha = Math.min(alpha, 0.02)
      draw()
      if (wasClick && options.onNodeClick) options.onNodeClick(nodes[index].path)
      return
    }
    if (!panning) return
    panning = false
    canvas.releasePointerCapture(event.pointerId)
    canvas.style.cursor = 'grab'
    if (!moved) {
      const index = hitTest(event.clientX, event.clientY)
      if (index >= 0 && options.onNodeClick) options.onNodeClick(nodes[index].path)
    }
  }

  function onPointerLeave(): void {
    if (hovered !== -1) {
      hovered = -1
      hoverNeighbors = new Set()
      draw()
    }
  }

  function onWheel(event: WheelEvent): void {
    if (!options.zoomable) return
    event.preventDefault()
    const rect = canvas.getBoundingClientRect()
    const mx = event.clientX - rect.left
    const my = event.clientY - rect.top
    const worldX = (mx - viewport.x) / viewport.scale
    const worldY = (my - viewport.y) / viewport.scale
    const next = Math.min(
      Math.max(viewport.scale * Math.exp(-event.deltaY * 0.0012), MIN_SCALE),
      MAX_SCALE
    )
    viewport.x = mx - worldX * next
    viewport.y = my - worldY * next
    viewport.scale = next
    draw()
  }

  function onDblClick(): void {
    fitView()
    draw()
  }

  const observer = new ResizeObserver(() => {
    measure()
    buildGraph()
    fitView()
    draw()
  })

  function setData(next: LinkGraph, nextOptions?: Partial<ForceGraphOptions>): void {
    if (nextOptions) options = { ...options, ...nextOptions }
    data = next
    palette = readPalette()
    buildGraph()
    alpha = 0.7
    ensureLoop()
    draw()
  }

  measure()
  buildGraph()
  fitView()
  const initialSteps = nodes.length > EXACT_LIMIT ? 30 : 150
  for (let i = 0; i < initialSteps; i++) simulateStep()
  fitView()
  draw()
  ensureLoop()

  observer.observe(container)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('dblclick', onDblClick)
  canvas.style.cursor = 'grab'

  return {
    destroy() {
      destroyed = true
      if (raf !== null) cancelAnimationFrame(raf)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDblClick)
    },
    setData,
    centerOn
  }
}
