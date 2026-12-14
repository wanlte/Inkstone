// tests/toc-entry.test.ts
import { expect, it } from 'vitest'
import { TOC_ENTRY_LABELS, tocMenuItems } from '../src/renderer/src/lib/toc/toc-entry'

it('入口文案与菜单项固定', () => {
  expect(TOC_ENTRY_LABELS.drawer).toBe('目录')
  expect(tocMenuItems()).toEqual([
    { id: 'open', label: '打开目录' },
    { id: 'generate', label: 'AI 生成目录…' }
  ])
})
