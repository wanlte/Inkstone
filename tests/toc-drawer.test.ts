import { expect, it } from 'vitest'
import { DRAWER_TITLES } from '../src/renderer/src/stores/uiStore'

it('抽屉新增目录标签且 title 完整', () => {
  expect(DRAWER_TITLES.toc).toBe('目录')
  expect(Object.keys(DRAWER_TITLES)).toEqual(['backlinks', 'links', 'ai', 'graph', 'toc'])
})
