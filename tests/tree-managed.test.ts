import { expect, it } from 'vitest'
import { splitManagedNodes } from '../src/renderer/src/lib/tree-managed'
import type { TreeNode } from '../src/shared/types'

it('拆分 managed 文件并去掉空目录', () => {
  const tree: TreeNode[] = [
    {
      type: 'dir',
      name: '笔记',
      path: '笔记',
      children: [
        { type: 'file', name: 'a.md', path: '笔记/a.md' },
        { type: 'file', name: '学习日志.md', path: '笔记/学习日志.md' }
      ]
    },
    {
      type: 'dir',
      name: '只有日志',
      path: '只有日志',
      children: [{ type: 'file', name: '错题本.md', path: '只有日志/错题本.md' }]
    },
    { type: 'file', name: '欢迎.md', path: '欢迎.md' },
    { type: 'dir', name: '空文件夹', path: '空文件夹', children: [] }
  ]
  const { regular, managed } = splitManagedNodes(tree)
  expect(managed.map((n) => n.path)).toEqual(['笔记/学习日志.md', '只有日志/错题本.md'])
  expect(regular.some((n) => n.path === '只有日志')).toBe(false)
  expect(regular.some((n) => n.path === '空文件夹')).toBe(true)
  const noteDir = regular.find((n) => n.type === 'dir' && n.path === '笔记')
  expect(noteDir?.type === 'dir' ? noteDir.children : []).toHaveLength(1)
})
