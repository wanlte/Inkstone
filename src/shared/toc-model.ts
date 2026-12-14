/** AI 目录：跨进程共享的数据契约与纯函数（node/vitest 可直接测） */

export type TocSource = 'local' | 'ai'

/** 定位类型：可选 slug 用于 Markdown/HTML 的双跳转（源码行 + 预览锚点） */
export type TocTarget =
  | { kind: 'line'; line: number; slug?: string }
  | { kind: 'anchor'; slug: string }
  | { kind: 'page'; page: number }
  | { kind: 'slide'; index: number }
  | { kind: 'none' }

export interface TocNode {
  id: string
  title: string
  level: number
  source: TocSource
  target: TocTarget
  children: TocNode[]
}

/** AI 输出契约（json_object）：sourceTitle 逐字引用原文，供回填定位 */
export interface AiTocItem {
  title: string
  level: number
  sourceTitle: string
}

/** 唯一 slug 规则：预览注入与目录节点必须同源 */
export function slugify(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .replace(/[`*_~[\]()#<>《》,.，。：:；;！!？?\/"'\\\s]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'section'
  )
}

/** 归一化匹配：去空白与标点，用于 AI sourceTitle 回填 */
export function normalizeHeading(title: string): string {
  return title.toLowerCase().replace(/[\s`*_~[\]()#<>《》,.，。：:；;！!？?\-]+/g, '')
}

export interface TocHeadingInput {
  title: string
  level: number
  target: TocTarget
}

export function buildTocTree(headings: readonly TocHeadingInput[], source: TocSource): TocNode[] {
  const roots: TocNode[] = []
  const stack: TocNode[] = []
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i]
    const level = Math.min(6, Math.max(1, Math.floor(h.level)))
    const node: TocNode = {
      id: `${source}-${i}-${slugify(h.title)}`,
      title: h.title,
      level,
      source,
      target: h.target,
      children: []
    }
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop()
    if (stack.length) stack[stack.length - 1].children.push(node)
    else roots.push(node)
    stack.push(node)
  }
  return roots
}

export interface TocRow {
  node: TocNode
  depth: number
}

export function flattenToc(
  nodes: readonly TocNode[],
  collapsed: Readonly<Record<string, boolean>> = {}
): TocRow[] {
  const rows: TocRow[] = []
  const walk = (list: readonly TocNode[], depth: number): void => {
    for (const node of list) {
      rows.push({ node, depth })
      if (!collapsed[node.id] && node.children.length) walk(node.children, depth + 1)
    }
  }
  walk(nodes, 0)
  return rows
}

export function isJumpable(target: TocTarget): boolean {
  return target.kind !== 'none'
}
