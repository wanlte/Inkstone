import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { LinkIndex } from '../src/main/services/link-index'
import { rebuildIndexes } from '../src/main/services/indexer'
import { linkIndex } from '../src/main/services/link-index'
import { searchIndex } from '../src/main/services/search-index'

function makeIndex(files: Record<string, string>): LinkIndex {
  const index = new LinkIndex()
  index.build(Object.entries(files).map(([rel, content]) => ({ rel, content })))
  return index
}

describe('LinkIndex', () => {
  it('建立正向/反向索引', () => {
    const index = makeIndex({
      'a.md': '链接到 [[b]]',
      'b.md': '目标笔记',
      'dir/c.md': '也链接 [[b]]'
    })
    const sources = index.backlinks('b.md').map((item) => item.sourcePath).sort()
    expect(sources).toEqual(['a.md', 'dir/c.md'])
  })

  it('保存内容后增量更新反链', () => {
    const index = makeIndex({ 'a.md': '[[b]]', 'b.md': '' })
    expect(index.backlinks('b.md')).toHaveLength(1)
    index.upsert('a.md', '不再链接')
    expect(index.backlinks('b.md')).toHaveLength(0)
  })

  it('同名文件按同目录优先解析', () => {
    const index = makeIndex({
      'a/note.md': '',
      'b/note.md': '',
      'a/x.md': '[[note]]'
    })
    expect(index.backlinks('a/note.md').map((item) => item.sourcePath)).toEqual(['a/x.md'])
    expect(index.backlinks('b/note.md')).toHaveLength(0)
  })

  it('新建文件后悬空链接自动接上', () => {
    const index = makeIndex({ 'a.md': '[[未来笔记]]' })
    expect(index.backlinks('未来笔记.md')).toHaveLength(0)
    index.upsert('未来笔记.md', '')
    expect(index.backlinks('未来笔记.md').map((item) => item.sourcePath)).toEqual(['a.md'])
  })

  it('删除文件后链接回退为悬空或改指其他同名候选', () => {
    const index = makeIndex({
      'a/x.md': '[[note]]',
      'a/note.md': '',
      'b/note.md': ''
    })
    expect(index.backlinks('a/note.md')).toHaveLength(1)
    index.remove('a/note.md')
    expect(index.backlinks('a/note.md')).toHaveLength(0)
    expect(index.backlinks('b/note.md').map((item) => item.sourcePath)).toEqual(['a/x.md'])
  })
})

describe('LinkIndex.resolve 与 neighbors', () => {
  const graphFiles = {
    'a.md': '[[b]]',
    'b.md': '[[c]]',
    'c.md': '[[a]]',
    'd.md': '[[b]]'
  }

  it('resolve 按名称/路径解析并忽略大小写', () => {
    const index = makeIndex({ 'dir/Note.md': '', 'a.md': '[[Note]]' })
    expect(index.resolve('a.md', 'note')).toBe('dir/Note.md')
    expect(index.resolve('a.md', 'dir/note')).toBe('dir/Note.md')
    expect(index.resolve('a.md', '不存在')).toBeNull()
  })

  it('neighbors depth1 沿出边+入边扩展', () => {
    const graph = makeIndex(graphFiles).neighbors('a.md', 1)
    expect(graph.nodes.map((node) => node.path)).toEqual(['a.md', 'b.md', 'c.md'])
    expect(graph.nodes[0].title).toBe('a')
    expect(graph.edges).toEqual([
      { source: 'a.md', target: 'b.md' },
      { source: 'b.md', target: 'c.md' },
      { source: 'c.md', target: 'a.md' }
    ])
  })

  it('neighbors depth2 继续扩展且深度被夹到 1-2', () => {
    const index = makeIndex(graphFiles)
    expect(index.neighbors('a.md', 2).nodes.map((node) => node.path)).toEqual([
      'a.md',
      'b.md',
      'c.md',
      'd.md'
    ])
    expect(index.neighbors('a.md', 0).nodes).toHaveLength(3)
    expect(index.neighbors('a.md', 99).nodes).toHaveLength(4)
  })

  it('悬空链接不进入图，重复边去重', () => {
    const index = makeIndex({ 'x.md': '[[missing]] [[missing]]', 'y.md': '' })
    const graph = index.neighbors('x.md', 2)
    expect(graph.nodes.map((node) => node.path)).toEqual(['x.md'])
    expect(graph.edges).toEqual([])

    const dup = makeIndex({ 'a.md': '[[b]] [[b]]', 'b.md': '' }).neighbors('a.md', 1)
    expect(dup.edges).toEqual([{ source: 'a.md', target: 'b.md' }])
  })

  it('节点数超过上限时截断到 80', () => {
    const files: Record<string, string> = { 'hub.md': '' }
    for (let i = 0; i < 100; i++) files[`n${i}.md`] = '[[hub]]'
    const graph = makeIndex(files).neighbors('hub.md', 1)
    expect(graph.nodes).toHaveLength(80)
    expect(graph.edges).toHaveLength(79)
  })
})

describe('启动扫描 + 搜索（真实 test-vault）', () => {
  const vaultRoot = path.resolve('test-vault')

  beforeAll(async () => {
    await rebuildIndexes(vaultRoot)
  })

  it('索引全部 md 标题', () => {
    const names = linkIndex.titles().map((entry) => entry.name)
    expect(names).toContain('欢迎')
    expect(names).toContain('链接示例')
  })

  it('欢迎.md 的链接出现在目标笔记反链中', () => {
    const sources = linkIndex.backlinks('笔记/链接示例.md').map((item) => item.sourcePath)
    expect(sources).toContain('欢迎.md')
  })

  it('中文全文搜索返回结果与行号', async () => {
    const hits = await searchIndex.query(vaultRoot, '链接')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.some((hit) => hit.path === '笔记/链接示例.md' || hit.path === '欢迎.md')).toBe(
      true
    )
    expect(hits[0].line).toBeGreaterThan(0)
  })
})
