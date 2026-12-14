// tests/toc-nav.test.ts
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../src/renderer/src/lib/toc/toc-bridge', () => ({
  previewAnchorBridge: { goto: vi.fn(() => true) },
  wordAnchorBridge: { goto: vi.fn(() => true) },
  pdfPageBridge: { goto: vi.fn(() => true) },
  pptSlideBridge: { goto: vi.fn(() => true) }
}))
vi.mock('../src/renderer/src/lib/editor-bridge', () => ({
  revealLineInEditor: vi.fn(() => false)
}))

import { pdfPageBridge, pptSlideBridge, previewAnchorBridge, wordAnchorBridge } from '../src/renderer/src/lib/toc/toc-bridge'
import { dispatchTocJump, recalibrateLineTarget } from '../src/renderer/src/lib/toc/toc-nav'

beforeEach(() => vi.clearAllMocks())

it('按 kind 分发到对应桥接', () => {
  dispatchTocJump({ kind: 'page', page: 7 }, 'pdf')
  expect(pdfPageBridge.goto).toHaveBeenCalledWith(7)
  dispatchTocJump({ kind: 'slide', index: 3 }, 'ppt')
  expect(pptSlideBridge.goto).toHaveBeenCalledWith(3)
  dispatchTocJump({ kind: 'anchor', slug: '引言' }, 'word')
  expect(wordAnchorBridge.goto).toHaveBeenCalledWith('引言')
  expect(dispatchTocJump({ kind: 'none' }, 'pdf')).toBe(false)
  expect(pdfPageBridge.goto).toHaveBeenCalledTimes(1)
})

it('markdown line 目标同时尝试编辑器与预览锚点', () => {
  dispatchTocJump({ kind: 'line', line: 2, slug: '概述' }, 'markdown')
  expect(previewAnchorBridge.goto).toHaveBeenCalledWith('概述')
})

it('点击前按标题重新解析行号，保留 slug', () => {
  const out = recalibrateLineTarget(
    { kind: 'line', line: 1, slug: '概述' },
    '概述',
    [{ title: '概述', line: 9, slug: '概述' }]
  )
  expect(out).toEqual({ kind: 'line', line: 9, slug: '概述' })
  expect(recalibrateLineTarget({ kind: 'page', page: 2 }, '概述', [])).toEqual({ kind: 'page', page: 2 })
})
