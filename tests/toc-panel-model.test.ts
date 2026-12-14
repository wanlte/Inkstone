import { expect, it } from 'vitest'
import { buildTocViewRows } from '../src/renderer/src/components/toc/toc-panel-model'
import { buildTocTree } from '../src/shared/toc-model'

it('视图行含深度与可跳标记', () => {
  const tree = buildTocTree([
    { title: '可跳', level: 1, target: { kind: 'line', line: 1 } },
    { title: '置灰', level: 2, target: { kind: 'none' } }
  ], 'ai')
  const rows = buildTocViewRows(tree, {})
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ depth: 0, jumpable: true })
  expect(rows[1]).toMatchObject({ depth: 1, jumpable: false })
  expect(rows[1].node.title).toBe('置灰')
})

it('折叠隐藏子节点', () => {
  const tree = buildTocTree([
    { title: '父', level: 1, target: { kind: 'line', line: 1 } },
    { title: '子', level: 2, target: { kind: 'line', line: 2 } }
  ], 'local')
  expect(buildTocViewRows(tree, {})).toHaveLength(2)
  expect(buildTocViewRows(tree, { [tree[0].id]: true })).toHaveLength(1)
})
