/** TocPanel 的纯视图模型 */
import { flattenToc, type TocNode, type TocRow } from '@shared/toc-model'

export interface TocViewRow extends TocRow {
  jumpable: boolean
}

export function buildTocViewRows(
  tree: readonly TocNode[],
  collapsed: Readonly<Record<string, boolean>>
): TocViewRow[] {
  return flattenToc(tree, collapsed).map((row) => ({
    ...row,
    jumpable: row.node.target.kind !== 'none'
  }))
}
