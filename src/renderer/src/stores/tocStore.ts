/** 目录 store：纯迁移在 toc-events.ts，这里只做 zustand 薄封装 + 异步编排 */
import type { DocKind } from '@shared/file-kind'
import { resolveAiTargets } from '@shared/toc-ai'
import { buildTocTree } from '@shared/toc-model'
import { create } from 'zustand'
import { api } from '../api'
import { buildLocalToc } from '../lib/toc/toc-extract'
import { readTocSource } from '../lib/toc/toc-source'
import { useDocStore } from './docStore'
import {
  applyTocEvent,
  flattenHeadings,
  TOC_INITIAL,
  type TocMode,
  type TocState
} from './toc-events'

interface TocActions {
  ensureLocal: (input: { path: string; kind: DocKind; content: string; binary: ArrayBuffer | null }) => Promise<void>
  generate: () => Promise<void>
  setMode: (mode: TocMode) => void
  activate: (id: string) => void
  invalidate: (path: string | null) => void
}

export const useTocStore = create<TocState & TocActions>((set, get) => ({
  ...TOC_INITIAL,
  setMode: (mode) => set((s) => applyTocEvent(s, { type: 'mode', mode })),
  activate: (id) => set((s) => applyTocEvent(s, { type: 'activate', id })),
  invalidate: (path) => set((s) => applyTocEvent(s, { type: 'invalidate', path })),

  async ensureLocal(input) {
    const { raw } = await readTocSource({ kind: input.kind, content: input.content, binary: input.binary })
    const tree = buildLocalToc(raw)
    set((s) =>
      applyTocEvent(s, {
        type: 'init',
        path: input.path,
        kind: input.kind,
        tree,
        localHeadings: flattenHeadings(tree)
      })
    )
  },

  async generate() {
    const { path, localHeadings } = get()
    if (!path) return
    set((s) => applyTocEvent(s, { type: 'loading' }))
    try {
      const { content, binaryData, activeKind } = useDocStore.getState()
      const { aiText } = await readTocSource({ kind: activeKind, content, binary: binaryData })
      const result = await api.toc.generate({ text: aiText, sourceRel: path, kind: activeKind })
      const tree = buildTocTree(resolveAiTargets(result.items, localHeadings), 'ai')
      set((s) => applyTocEvent(s, { type: 'ai', tree }))
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      set((s) => applyTocEvent(s, { type: 'error', message: `AI 生成失败，已显示本地目录：${reason}` }))
    }
  }
}))
