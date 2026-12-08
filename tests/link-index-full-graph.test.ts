import { describe, expect, it } from 'vitest'
import { LinkIndex } from '../src/main/services/link-index'

function makeIndex(files: Record<string, string>): LinkIndex {
  const index = new LinkIndex()
  index.build(Object.entries(files).map(([rel, content]) => ({ rel, content })))
  return index
}

describe('LinkIndex.fullGraph', () => {
  it('包含所有笔记（含孤立笔记）', () => {
    const index = makeIndex({
      'a.md': '[[b]]',
      'b.md': '',
      '孤岛.md': '没有任何链接'
    })
    const graph = index.fullGraph()
    expect(graph.nodes.map((node) => node.path).sort()).toEqual(['a.md', 'b.md', '孤岛.md'])
  })

  it('边只包含能解析的链接并去重', () => {
    const index = makeIndex({
      'a.md': '[[b]] [[b|别名]] [[悬空]]',
      'b.md': ''
    })
    const graph = index.fullGraph()
    expect(graph.edges).toEqual([{ source: 'a.md', target: 'b.md' }])
  })

  it('双向链接保留两条有向边', () => {
    const index = makeIndex({
      'a.md': '[[b]]',
      'b.md': '[[a]]'
    })
    const edges = index.fullGraph().edges
    expect(edges).toHaveLength(2)
    expect(edges).toContainEqual({ source: 'a.md', target: 'b.md' })
    expect(edges).toContainEqual({ source: 'b.md', target: 'a.md' })
  })
})
