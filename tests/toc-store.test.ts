// tests/toc-store.test.ts
import { expect, it, vi } from 'vitest'
import { applyTocEvent, flattenHeadings, TOC_INITIAL } from '../src/renderer/src/stores/toc-events'
import type { TocNode } from '../src/shared/toc-model'

// 顶部：tocStore 依赖 api（window.api），node 下必须 mock
vi.mock('../src/renderer/src/api', () => ({ api: { toc: { generate: vi.fn() } } }))

const tree: TocNode[] = [
  { id: 'local-0-标题', title: '标题', level: 1, source: 'local', target: { kind: 'line', line: 1 }, children: [
    { id: 'local-1-子标题', title: '子标题', level: 2, source: 'local', target: { kind: 'line', line: 3 }, children: [] }
  ] }
]

it('init/本地树与标题展平', () => {
  const state = applyTocEvent(TOC_INITIAL, {
    type: 'init', path: 'a.md', kind: 'markdown', tree, localHeadings: flattenHeadings(tree)
  })
  expect(state.status).toBe('ready')
  expect(state.mode).toBe('local')
  expect(state.localHeadings.map((h) => h.title)).toEqual(['标题', '子标题'])
})

it('文档切换失效旧目录，同 path 不变', () => {
  const ready = applyTocEvent(TOC_INITIAL, {
    type: 'init', path: 'a.md', kind: 'markdown', tree, localHeadings: []
  })
  expect(applyTocEvent(ready, { type: 'invalidate', path: 'a.md' })).toBe(ready)
  expect(applyTocEvent(ready, { type: 'invalidate', path: 'b.md' }).tree).toEqual([])
  expect(applyTocEvent(ready, { type: 'invalidate', path: null }).path).toBeNull()
})

it('loading/ai/error/activate/mode 迁移', () => {
  let s = applyTocEvent(TOC_INITIAL, { type: 'loading' })
  expect(s.status).toBe('loading')
  s = applyTocEvent(s, { type: 'ai', tree })
  expect(s).toMatchObject({ status: 'ready', mode: 'ai', message: null })
  s = applyTocEvent(s, { type: 'activate', id: tree[0].id })
  expect(s.activeId).toBe(tree[0].id)
  s = applyTocEvent(s, { type: 'error', message: 'AI 生成失败，已显示本地目录：网络错误' })
  expect(s).toMatchObject({ status: 'error', mode: 'local' })
  expect(s.message).toContain('已显示本地目录')
  s = applyTocEvent(s, { type: 'mode', mode: 'ai' })
  expect(s.mode).toBe('ai')
})

it('store 薄封装暴露完整动作', async () => {
  const mod = await import('../src/renderer/src/stores/tocStore')
  const state = mod.useTocStore.getState()
  for (const key of ['ensureLocal', 'generate', 'setMode', 'activate', 'invalidate'] as const) {
    expect(typeof state[key]).toBe('function')
  }
})
