import type { TreeNode } from '@shared/types'
import { isManagedFile } from '@shared/app-files'

export function splitManagedNodes(nodes: TreeNode[]): {
  regular: TreeNode[]
  managed: TreeNode[]
} {
  const regular: TreeNode[] = []
  const managed: TreeNode[] = []
  for (const node of nodes) {
    if (node.type === 'file') {
      if (isManagedFile(node.path)) managed.push(node)
      else regular.push(node)
      continue
    }
    const split = splitManagedNodes(node.children)
    managed.push(...split.managed)
    if (split.regular.length > 0 || node.children.length === 0) {
      regular.push({ ...node, children: split.regular })
    }
  }
  return { regular, managed }
}
