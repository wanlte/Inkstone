/** tocStore 的纯迁移函数，便于 node 下单测；zustand 仅做薄封装 */
import type { DocKind } from '@shared/file-kind'
import type { TocNode } from '@shared/toc-model'
import type { RawHeading } from '@shared/toc-parse'

export type TocMode = 'local' | 'ai'
export type TocStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface TocState {
  path: string | null
  kind: DocKind | null
  mode: TocMode
  status: TocStatus
  tree: TocNode[]
  localHeadings: RawHeading[]
  activeId: string | null
  message: string | null
}

export const TOC_INITIAL: TocState = {
  path: null,
  kind: null,
  mode: 'local',
  status: 'idle',
  tree: [],
  localHeadings: [],
  activeId: null,
  message: null
}

export type TocEvent =
  | { type: 'init'; path: string; kind: DocKind; tree: TocNode[]; localHeadings: RawHeading[] }
  | { type: 'invalidate'; path: string | null }
  | { type: 'mode'; mode: TocMode }
  | { type: 'loading' }
  | { type: 'ai'; tree: TocNode[] }
  | { type: 'error'; message: string }
  | { type: 'activate'; id: string }

export function flattenHeadings(nodes: readonly TocNode[]): RawHeading[] {
  const out: RawHeading[] = []
  const walk = (list: readonly TocNode[]): void => {
    for (const n of list) {
      out.push({ title: n.title, level: n.level, target: n.target })
      walk(n.children)
    }
  }
  walk(nodes)
  return out
}

export function applyTocEvent(state: TocState, event: TocEvent): TocState {
  switch (event.type) {
    case 'init':
      return {
        ...TOC_INITIAL,
        path: event.path,
        kind: event.kind,
        tree: event.tree,
        localHeadings: event.localHeadings,
        status: 'ready',
        mode: 'local'
      }
    case 'invalidate':
      return event.path === state.path ? state : { ...TOC_INITIAL }
    case 'mode':
      return { ...state, mode: event.mode }
    case 'loading':
      return { ...state, status: 'loading', message: null }
    case 'ai':
      return { ...state, status: 'ready', mode: 'ai', tree: event.tree, message: null }
    case 'error':
      return { ...state, status: 'error', mode: 'local', message: event.message }
    case 'activate':
      return { ...state, activeId: event.id }
  }
}
