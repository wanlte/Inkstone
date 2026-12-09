import type { Backlink, LinkGraph, LinkGraphEdge, LinkGraphNode, TitleEntry } from '../../shared/types'
import { extractLinks, normalizeTarget, pickBestCandidate, type ParsedLink } from '../../shared/wikilink'
import { hashContent } from '../lib/fs-utils'

const MAX_GRAPH_NODES = 80
const MAX_GRAPH_DEPTH = 2

export interface LinkRef extends ParsedLink {
  resolved: string | null
}

export interface LinkReference {
  sourcePath: string
  link: LinkRef
}

function baseName(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

function relNoExt(rel: string): string {
  return rel.replace(/\.md$/i, '')
}

function targetKey(target: string): string {
  const normalized = normalizeTarget(target).toLowerCase()
  return normalized.includes('/') ? `p:${normalized}` : `n:${normalized}`
}

function addToSetMap(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key)
  if (set) set.add(value)
  else map.set(key, new Set([value]))
}

function removeFromSetMap(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key)
  if (!set) return
  set.delete(value)
  if (set.size === 0) map.delete(key)
}

export class LinkIndex {
  private outgoing = new Map<string, LinkRef[]>()
  private incoming = new Map<string, Set<string>>()
  private byName = new Map<string, Set<string>>()
  private byPath = new Map<string, string>()
  private dangling = new Map<string, Set<string>>()
  private hashes = new Map<string, string>()
  private names = new Map<string, string>()

  reset(): void {
    this.outgoing.clear()
    this.incoming.clear()
    this.byName.clear()
    this.byPath.clear()
    this.dangling.clear()
    this.hashes.clear()
    this.names.clear()
  }

  build(entries: Array<{ rel: string; content: string }>): void {
    this.reset()
    for (const entry of entries) this.registerFile(entry.rel)
    for (const entry of entries) {
      const links = extractLinks(entry.content).map((link) => ({
        ...link,
        resolved: this.resolveLink(link.target, entry.rel)
      }))
      this.outgoing.set(entry.rel, links)
      this.hashes.set(entry.rel, hashContent(entry.content))
      for (const link of links) this.addContrib(entry.rel, link)
    }
  }

  upsert(rel: string, content: string): void {
    const hash = hashContent(content)
    if (this.hashes.get(rel) === hash && this.names.has(rel)) return

    this.registerFile(rel)
    this.hashes.set(rel, hash)

    const previous = this.outgoing.get(rel) ?? []
    for (const link of previous) this.removeContrib(rel, link)

    const next = extractLinks(content).map((link) => ({
      ...link,
      resolved: this.resolveLink(link.target, rel)
    }))
    this.outgoing.set(rel, next)
    for (const link of next) this.addContrib(rel, link)
  }

  remove(rel: string): void {
    const previous = this.outgoing.get(rel) ?? []
    for (const link of previous) this.removeContrib(rel, link)
    this.outgoing.delete(rel)
    this.hashes.delete(rel)

    const affectedSources = new Set(this.incoming.get(rel) ?? [])
    this.incoming.delete(rel)
    this.unregisterFile(rel)

    for (const source of affectedSources) this.reresolve(source)
  }

  backlinks(target: string): Backlink[] {
    const sources = this.incoming.get(target)
    if (!sources) return []

    const result: Backlink[] = []
    for (const source of sources) {
      const sourceTitle = this.names.get(source) ?? baseName(source)
      for (const link of this.outgoing.get(source) ?? []) {
        if (link.resolved !== target) continue
        result.push({
          sourcePath: source,
          sourceTitle,
          line: link.line,
          context: link.context,
          raw: link.raw,
          heading: link.heading
        })
      }
    }

    return result.sort((a, b) =>
      a.sourcePath === b.sourcePath
        ? a.line - b.line
        : a.sourcePath.localeCompare(b.sourcePath, 'zh-Hans-CN')
    )
  }

  titles(): TitleEntry[] {
    return [...this.names.entries()]
      .map(([path, name]) => ({ path, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN') || a.path.localeCompare(b.path))
  }

  linkCount(rel: string): number {
    const outgoing = (this.outgoing.get(rel) ?? []).filter((link) => link.resolved !== null).length
    return (this.incoming.get(rel)?.size ?? 0) + outgoing
  }

  referencesTo(target: string): LinkReference[] {
    const sources = this.incoming.get(target)
    if (!sources) return []

    const result: LinkReference[] = []
    for (const sourcePath of sources) {
      for (const link of this.outgoing.get(sourcePath) ?? []) {
        if (link.resolved === target) result.push({ sourcePath, link })
      }
    }
    return result
  }

  resolve(sourceRel: string, target: string): string | null {
    return this.resolveLink(target, sourceRel)
  }

  fullGraph(): LinkGraph {
    const nodes: LinkGraphNode[] = [...this.names.entries()].map(([path, title]) => ({
      path,
      title
    }))

    const edges: LinkGraphEdge[] = []
    const seen = new Set<string>()
    for (const [source, links] of this.outgoing) {
      for (const link of links) {
        const target = link.resolved
        if (!target) continue
        const key = `${source}\u0000${target}`
        if (seen.has(key)) continue
        seen.add(key)
        edges.push({ source, target })
      }
    }

    return { nodes, edges }
  }

  neighbors(rel: string, depth = 1): LinkGraph {    const maxDepth = Math.min(
      Math.max(Number.isFinite(depth) ? Math.trunc(depth) : 1, 1),
      MAX_GRAPH_DEPTH
    )
    const visited = new Set<string>([rel])
    const order: string[] = [rel]
    let frontier: string[] = [rel]

    for (let level = 0; level < maxDepth; level++) {
      const next: string[] = []
      for (const current of frontier) {
        for (const neighbor of this.neighborPaths(current)) {
          if (visited.has(neighbor)) continue
          visited.add(neighbor)
          order.push(neighbor)
          next.push(neighbor)
          if (order.length >= MAX_GRAPH_NODES) break
        }
        if (order.length >= MAX_GRAPH_NODES) break
      }
      frontier = next
      if (frontier.length === 0 || order.length >= MAX_GRAPH_NODES) break
    }

    const nodes: LinkGraphNode[] = order.map((path) => ({
      path,
      title: this.names.get(path) ?? baseName(path)
    }))

    const edges: LinkGraphEdge[] = []
    const seenEdges = new Set<string>()
    for (const source of order) {
      for (const link of this.outgoing.get(source) ?? []) {
        const target = link.resolved
        if (!target || !visited.has(target)) continue
        const key = `${source}\u0000${target}`
        if (seenEdges.has(key)) continue
        seenEdges.add(key)
        edges.push({ source, target })
      }
    }

    return { nodes, edges }
  }

  private neighborPaths(rel: string): string[] {
    const result = new Set<string>()
    for (const link of this.outgoing.get(rel) ?? []) {
      if (link.resolved) result.add(link.resolved)
    }
    for (const source of this.incoming.get(rel) ?? []) result.add(source)
    return [...result]
  }

  private registerFile(rel: string): void {
    if (this.names.has(rel)) return
    const name = baseName(rel)
    this.names.set(rel, name)
    addToSetMap(this.byName, name.toLowerCase(), rel)
    this.byPath.set(relNoExt(rel).toLowerCase(), rel)
    // 新文件出现后，之前悬空的同名/同路径链接可能可以接上了
    this.rebindDangling(rel)
  }

  private unregisterFile(rel: string): void {
    const name = this.names.get(rel)
    if (name === undefined) return
    this.names.delete(rel)
    removeFromSetMap(this.byName, name.toLowerCase(), rel)
    this.byPath.delete(relNoExt(rel).toLowerCase())
  }

  private rebindDangling(newRel: string): void {
    const keys = [`n:${baseName(newRel).toLowerCase()}`, `p:${relNoExt(newRel).toLowerCase()}`]
    for (const key of keys) {
      const sources = this.dangling.get(key)
      if (!sources) continue
      for (const source of [...sources]) this.reresolve(source)
    }
  }

  private resolveLink(target: string, sourceRel: string): string | null {
    const normalized = normalizeTarget(target)
    if (!normalized) return null
    const lower = normalized.toLowerCase()

    const candidates = normalized.includes('/')
      ? [this.byPath.get(lower)].filter((candidate): candidate is string => Boolean(candidate))
      : [...(this.byName.get(lower) ?? [])]

    if (candidates.length === 0) return null
    if (candidates.length === 1) return candidates[0]
    return pickBestCandidate(candidates, sourceRel, normalized)
  }

  private addContrib(source: string, link: LinkRef): void {
    if (link.resolved) addToSetMap(this.incoming, link.resolved, source)
    else addToSetMap(this.dangling, targetKey(link.target), source)
  }

  private removeContrib(source: string, link: LinkRef): void {
    if (link.resolved) removeFromSetMap(this.incoming, link.resolved, source)
    else removeFromSetMap(this.dangling, targetKey(link.target), source)
  }

  /** 文件名表变化后，重新裁决某篇笔记的全部链接（不重新读取内容） */
  private reresolve(source: string): void {
    const links = this.outgoing.get(source)
    if (!links) return

    for (const link of links) {
      const next = this.resolveLink(link.target, source)
      if (next === link.resolved) continue

      if (link.resolved) removeFromSetMap(this.incoming, link.resolved, source)
      else removeFromSetMap(this.dangling, targetKey(link.target), source)

      link.resolved = next
      if (next) addToSetMap(this.incoming, next, source)
      else addToSetMap(this.dangling, targetKey(link.target), source)
    }
  }
}

export const linkIndex = new LinkIndex()
