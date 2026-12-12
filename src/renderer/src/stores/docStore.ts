import { create } from 'zustand'
import { docKindOf, isDocumentFile, type DocKind } from '@shared/file-kind'
import { api } from '../api'
import { nextTabAfterClose } from './doc-tab-utils'
import { useUiStore } from './uiStore'

export type DocStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'conflict' | 'deleted'

export interface DocTab {
  path: string
  dirty: boolean
  status: DocStatus
}

interface DocBuffer {
  content: string
  savedContent: string
  mtime: number | null
  dirty: boolean
  status: DocStatus
}

interface BinaryBuffer {
  data: ArrayBuffer
  mtime: number
}

interface DocState {
  path: string | null
  content: string
  savedContent: string
  mtime: number | null
  dirty: boolean
  status: DocStatus
  externalRev: number
  lastError: string | null
  revealLine: number | null
  indexRev: number
  tabs: DocTab[]
  /** 当前活动文件的类型；只读文档也复用同一套 tab/path */
  activeKind: DocKind
  /** 当前只读文档的二进制内容，仅 PDF/Word/PPT 时有值 */
  binaryData: ArrayBuffer | null
  /** 二进制内容变更计数，查看器据此重挂载 */
  binaryRev: number
  openFile: (rel: string, line?: number) => Promise<void>
  restoreTabs: (rels: string[], active: string | null) => Promise<void>
  switchTab: (rel: string) => Promise<void>
  closeTab: (rel: string) => Promise<void>
  closeTabsUnder: (prefix: string) => Promise<void>
  retargetFile: (oldRel: string, newRel: string, mtime: number) => void
  onEditorChange: (text: string) => void
  /** 保存只读文档的编辑结果（PDF 编辑），写入磁盘并刷新查看器 */
  saveBinaryDoc: (rel: string, data: ArrayBuffer) => Promise<{ ok: boolean; error?: string }>
  save: () => Promise<void>
  reloadFromDisk: () => Promise<void>
  overwriteWithLocal: () => Promise<void>
  handleExternalChange: (rel: string) => Promise<void>
  isDirtyPath: (rel: string) => boolean
  refreshBufferFromDisk: (rel: string) => Promise<void>
  flushAll: () => Promise<boolean>
  closeFile: () => void
}

const AUTOSAVE_DELAY_MS = 500

let saveTimer: ReturnType<typeof setTimeout> | null = null
let openSeq = 0

const buffers = new Map<string, DocBuffer>()
const binaryBuffers = new Map<string, BinaryBuffer>()

function clearSaveTimer(): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

function updateTab(tabs: DocTab[], path: string, patch: Partial<DocTab>): DocTab[] {
  return tabs.map((tab) => (tab.path === path ? { ...tab, ...patch } : tab))
}

type SaveResult = 'ok' | 'conflict' | 'error' | 'skipped'

export const useDocStore = create<DocState>((set, get) => {
  const scheduleSave = (): void => {
    clearSaveTimer()
    saveTimer = setTimeout(() => {
      void get().save()
    }, AUTOSAVE_DELAY_MS)
  }

  const activate = (rel: string, line: number | null): void => {
    const bin = binaryBuffers.get(rel)
    if (bin) {
      set((state) => ({
        path: rel,
        activeKind: docKindOf(rel),
        binaryData: bin.data,
        binaryRev: state.binaryRev + 1,
        content: '',
        savedContent: '',
        mtime: bin.mtime,
        dirty: false,
        status: 'idle',
        externalRev: state.externalRev + 1,
        lastError: null,
        revealLine: null
      }))
      return
    }

    const buf = buffers.get(rel)
    if (!buf) return
    set((state) => ({
      path: rel,
      activeKind: docKindOf(rel),
      binaryData: null,
      binaryRev: state.binaryRev + 1,
      content: buf.content,
      savedContent: buf.savedContent,
      mtime: buf.mtime,
      dirty: buf.dirty,
      status: buf.status,
      externalRev: state.externalRev + 1,
      lastError: null,
      revealLine: line
    }))
    if (buf.dirty && buf.status !== 'conflict') scheduleSave()
  }

  const saveBuffer = async (rel: string): Promise<SaveResult> => {
    const buf = buffers.get(rel)
    if (!buf || !buf.dirty) return 'skipped'
    const content = buf.content
    const baseMtime = buf.mtime
    buf.status = 'saving'
    set((state) => ({
      ...(state.path === rel ? { status: 'saving' as DocStatus } : {}),
      tabs: updateTab(state.tabs, rel, { status: 'saving' })
    }))

    try {
      const result = await api.file.write(rel, content, baseMtime)
      const current = buffers.get(rel)
      if (!current) return 'skipped'
      if (result.status === 'conflict') {
        current.status = 'conflict'
        set((state) => ({
          ...(state.path === rel ? { status: 'conflict' as DocStatus } : {}),
          tabs: updateTab(state.tabs, rel, { status: 'conflict' })
        }))
        return 'conflict'
      }

      const stillSame = current.content === content
      current.mtime = result.mtime
      current.savedContent = content
      current.dirty = !stillSame
      current.status = stillSame ? 'saved' : 'dirty'
      set((state) => ({
        ...(state.path === rel
          ? {
              mtime: result.mtime,
              savedContent: content,
              dirty: !stillSame,
              status: (stillSame ? 'saved' : 'dirty') as DocStatus,
              lastError: null
            }
          : {}),
        tabs: updateTab(state.tabs, rel, {
          dirty: !stillSame,
          status: stillSame ? 'saved' : 'dirty'
        })
      }))
      return 'ok'
    } catch (err) {
      const current = buffers.get(rel)
      if (current) current.status = 'dirty'
      set((state) => ({
        ...(state.path === rel
          ? { status: 'dirty' as DocStatus, lastError: `保存失败：${String(err)}` }
          : {}),
        tabs: updateTab(state.tabs, rel, { status: 'dirty' })
      }))
      return 'error'
    }
  }

  const flushActive = async (): Promise<boolean> => {
    clearSaveTimer()
    const { path, dirty } = get()
    if (!path || !dirty) return true
    const result = await saveBuffer(path)
    return result !== 'conflict'
  }

  return {
    path: null,
    content: '',
    savedContent: '',
    mtime: null,
    dirty: false,
    status: 'idle',
    externalRev: 0,
    lastError: null,
    revealLine: null,
    indexRev: 0,
    tabs: [],
    activeKind: 'markdown',
    binaryData: null,
    binaryRev: 0,

    async openFile(rel, line) {
      useUiStore.getState().setMainView('editor')
      if (get().path === rel) {
        if (line !== undefined) {
          set((state) => ({ revealLine: line, externalRev: state.externalRev + 1 }))
        }
        return
      }

      const seq = ++openSeq
      clearSaveTimer()
      if (!(await flushActive())) return
      if (seq !== openSeq) return

      // 只读文档：走二进制通道，不进入文本缓冲与自动保存
      if (isDocumentFile(rel)) {
        if (binaryBuffers.has(rel)) {
          activate(rel, null)
          return
        }
        try {
          const result = await api.file.readBinary(rel)
          if (seq !== openSeq) return
          binaryBuffers.set(rel, { data: result.data, mtime: result.mtime })
          set((state) => ({
            tabs: [...state.tabs, { path: rel, dirty: false, status: 'idle' }]
          }))
          activate(rel, null)
        } catch (err) {
          if (seq !== openSeq) return
          set({ lastError: `打开文档失败：${String(err)}` })
        }
        return
      }

      if (buffers.has(rel)) {
        activate(rel, line ?? null)
        return
      }

      try {
        const data = await api.file.read(rel)
        if (seq !== openSeq) return
        buffers.set(rel, {
          content: data.content,
          savedContent: data.content,
          mtime: data.mtime,
          dirty: false,
          status: 'idle'
        })
        set((state) => ({
          tabs: [...state.tabs, { path: rel, dirty: false, status: 'idle' }],
          path: rel,
          content: data.content,
          savedContent: data.content,
          mtime: data.mtime,
          dirty: false,
          status: 'idle',
          externalRev: state.externalRev + 1,
          lastError: null,
          revealLine: line ?? null
        }))
      } catch (err) {
        if (seq !== openSeq) return
        set({ lastError: `打开文件失败：${String(err)}` })
      }
    },

    async restoreTabs(rels, active) {
      const seq = ++openSeq
      clearSaveTimer()
      const loaded: { path: string; content: string; mtime: number }[] = []
      const loadedBinary: { path: string; data: ArrayBuffer; mtime: number }[] = []
      for (const rel of rels) {
        try {
          if (isDocumentFile(rel)) {
            const data = await api.file.readBinary(rel)
            if (seq !== openSeq) return
            loadedBinary.push({ path: rel, data: data.data, mtime: data.mtime })
          } else {
            const data = await api.file.read(rel)
            if (seq !== openSeq) return
            loaded.push({ path: rel, content: data.content, mtime: data.mtime })
          }
        } catch {
          // 恢复时文件已不存在，跳过该标签
        }
      }
      if (seq !== openSeq || (loaded.length === 0 && loadedBinary.length === 0)) return

      for (const item of loaded) {
        buffers.set(item.path, {
          content: item.content,
          savedContent: item.content,
          mtime: item.mtime,
          dirty: false,
          status: 'idle'
        })
      }
      for (const item of loadedBinary) {
        binaryBuffers.set(item.path, { data: item.data, mtime: item.mtime })
      }

      const paths = [...loaded.map((item) => item.path), ...loadedBinary.map((item) => item.path)]
      const activePath = active !== null && paths.includes(active) ? active : paths[0]
      const activeText = loaded.find((item) => item.path === activePath)
      const activeBin = loadedBinary.find((item) => item.path === activePath)
      set((state) => ({
        tabs: paths.map((path) => ({
          path,
          dirty: false,
          status: 'idle' as DocStatus
        })),
        path: activePath,
        activeKind: docKindOf(activePath),
        binaryData: activeBin?.data ?? null,
        binaryRev: activeBin ? state.binaryRev + 1 : state.binaryRev,
        content: activeText?.content ?? '',
        savedContent: activeText?.content ?? '',
        mtime: activeText?.mtime ?? activeBin?.mtime ?? null,
        dirty: false,
        status: 'idle',
        externalRev: state.externalRev + 1,
        lastError: null,
        revealLine: null
      }))
    },

    async switchTab(rel) {
      useUiStore.getState().setMainView('editor')
      if (get().path === rel) return
      if (!buffers.has(rel) && !binaryBuffers.has(rel)) return
      const seq = ++openSeq
      clearSaveTimer()
      if (!(await flushActive())) return
      if (seq !== openSeq) return
      activate(rel, null)
    },

    async closeTab(rel) {
      const buf = buffers.get(rel)
      const binary = binaryBuffers.get(rel)
      if (!buf && !binary) return
      const wasActive = get().path === rel
      if (wasActive) clearSaveTimer()

      if (buf?.dirty) {
        const result = await saveBuffer(rel)
        if (result === 'conflict' || result === 'error') return
      }

      const paths = get().tabs.map((tab) => tab.path)
      const next = nextTabAfterClose(paths, rel)
      buffers.delete(rel)
      binaryBuffers.delete(rel)
      set({ tabs: get().tabs.filter((tab) => tab.path !== rel) })

      if (!wasActive) {
        const activePath = get().path
        const activeBuf = activePath ? buffers.get(activePath) : undefined
        if (activeBuf?.dirty) scheduleSave()
        return
      }

      if (next) {
        activate(next, null)
      } else {
        get().closeFile()
      }
    },

    async closeTabsUnder(prefix) {
      if (!prefix) return
      const targets = get()
        .tabs.map((tab) => tab.path)
        .filter((rel) => rel === prefix || rel.startsWith(`${prefix}/`))
      for (const rel of targets) await get().closeTab(rel)
    },

    retargetFile(oldRel, newRel, mtime) {
      if (oldRel === newRel) return

      const binary = binaryBuffers.get(oldRel)
      if (binary) {
        binaryBuffers.delete(oldRel)
        binaryBuffers.set(newRel, { ...binary, mtime })
        const wasActive = get().path === oldRel
        set((state) => ({
          tabs: state.tabs.map((tab) => (tab.path === oldRel ? { ...tab, path: newRel } : tab)),
          ...(wasActive
            ? {
                path: newRel,
                activeKind: docKindOf(newRel),
                mtime,
                binaryRev: state.binaryRev + 1,
                revealLine: null,
                lastError: null
              }
            : {})
        }))
        return
      }

      const buf = buffers.get(oldRel)
      if (!buf) return

      buffers.delete(oldRel)
      buffers.set(newRel, { ...buf, mtime })
      const wasActive = get().path === oldRel
      set((state) => ({
        tabs: state.tabs.map((tab) => (tab.path === oldRel ? { ...tab, path: newRel } : tab)),
        ...(wasActive
          ? {
              path: newRel,
              content: buf.content,
              savedContent: buf.savedContent,
              mtime,
              dirty: buf.dirty,
              status: buf.status,
              externalRev: state.externalRev + 1,
              revealLine: null,
              lastError: null
            }
          : {})
      }))
    },

    onEditorChange(text) {
      const { path, content, status } = get()
      if (!path || text === content) return
      const buf = buffers.get(path)
      if (buf) {
        buf.content = text
        buf.dirty = true
        if (buf.status !== 'saving') buf.status = 'dirty'
      }
      const nextStatus: DocStatus = status === 'saving' ? 'saving' : 'dirty'
      set((state) => ({
        content: text,
        dirty: true,
        status: nextStatus,
        tabs: updateTab(state.tabs, path, { dirty: true, status: nextStatus })
      }))
      scheduleSave()
    },

    async saveBinaryDoc(rel, data) {
      const bin = binaryBuffers.get(rel)
      const baseMtime = bin?.mtime ?? null
      try {
        const result = await api.file.writeBinary(rel, data, baseMtime)
        if (result.status === 'conflict') {
          return { ok: false, error: '文件已被外部修改，请重新打开后再试' }
        }
        const nextBuffer: BinaryBuffer = { data, mtime: result.mtime }
        binaryBuffers.set(rel, nextBuffer)
        set((state) => ({
          binaryData: state.path === rel ? data : state.binaryData,
          binaryRev: state.path === rel ? state.binaryRev + 1 : state.binaryRev,
          mtime: state.path === rel ? result.mtime : state.mtime
        }))
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },

    async save() {
      clearSaveTimer()
      const { path } = get()
      if (!path) return
      const result = await saveBuffer(path)
      const buf = buffers.get(path)
      if (result === 'ok' && buf?.dirty && get().path === path) scheduleSave()
    },

    async reloadFromDisk() {
      const { path } = get()
      if (!path || isDocumentFile(path)) return
      try {
        const data = await api.file.read(path)
        const buf = buffers.get(path)
        if (buf) {
          buf.content = data.content
          buf.savedContent = data.content
          buf.mtime = data.mtime
          buf.dirty = false
          buf.status = 'idle'
        }
        set((state) => ({
          content: data.content,
          savedContent: data.content,
          mtime: data.mtime,
          dirty: false,
          status: 'idle',
          lastError: null,
          externalRev: state.externalRev + 1,
          tabs: updateTab(state.tabs, path, { dirty: false, status: 'idle' })
        }))
      } catch (err) {
        const buf = buffers.get(path)
        if (buf) buf.status = 'deleted'
        set((state) => ({
          status: 'deleted',
          lastError: `重新加载失败：${String(err)}`,
          tabs: updateTab(state.tabs, path, { status: 'deleted' })
        }))
      }
    },

    async overwriteWithLocal() {
      const { path, content } = get()
      if (!path || isDocumentFile(path)) return
      try {
        const result = await api.file.write(path, content, null)
        if (result.status !== 'ok') return
        const stillSame = get().content === content
        const nextStatus: DocStatus = stillSame ? 'saved' : 'dirty'
        const buf = buffers.get(path)
        if (buf) {
          buf.mtime = result.mtime
          buf.savedContent = content
          buf.dirty = !stillSame
          buf.status = nextStatus
        }
        set((state) => ({
          mtime: result.mtime,
          savedContent: content,
          dirty: !stillSame,
          status: nextStatus,
          lastError: null,
          tabs: updateTab(state.tabs, path, { dirty: !stillSame, status: nextStatus })
        }))
        if (!stillSame) scheduleSave()
      } catch (err) {
        set({ lastError: `保存失败：${String(err)}` })
      }
    },

    async handleExternalChange(rel) {
      // 只读文档不参与文本变更检测；外部改动由 watcher 的 tree-changed 刷新
      if (binaryBuffers.has(rel)) return
      if (get().path === rel) {
        try {
          const data = await api.file.read(rel)
          if (get().path !== rel) return
          if (get().dirty) {
            const buf = buffers.get(rel)
            if (buf) buf.status = 'conflict'
            set((state) => ({
              status: 'conflict',
              tabs: updateTab(state.tabs, rel, { status: 'conflict' })
            }))
            return
          }
          const buf = buffers.get(rel)
          if (buf) {
            buf.content = data.content
            buf.savedContent = data.content
            buf.mtime = data.mtime
            buf.dirty = false
            buf.status = 'idle'
          }
          set((state) => ({
            content: data.content,
            savedContent: data.content,
            mtime: data.mtime,
            status: 'idle',
            externalRev: state.externalRev + 1,
            tabs: updateTab(state.tabs, rel, { dirty: false, status: 'idle' })
          }))
        } catch {
          const buf = buffers.get(rel)
          if (buf) buf.status = 'deleted'
          if (get().path === rel) {
            set((state) => ({
              status: 'deleted',
              tabs: updateTab(state.tabs, rel, { status: 'deleted' })
            }))
          }
        }
        return
      }

      const buf = buffers.get(rel)
      if (!buf) return
      try {
        const data = await api.file.read(rel)
        if (get().path === rel) return
        if (buf.dirty) {
          buf.status = 'conflict'
          set((state) => ({
            tabs: updateTab(state.tabs, rel, { status: 'conflict' })
          }))
          return
        }
        buf.content = data.content
        buf.savedContent = data.content
        buf.mtime = data.mtime
        buf.dirty = false
        buf.status = 'idle'
        set((state) => ({
          tabs: updateTab(state.tabs, rel, { dirty: false, status: 'idle' })
        }))
      } catch {
        buf.status = 'deleted'
        set((state) => ({
          tabs: updateTab(state.tabs, rel, { status: 'deleted' })
        }))
      }
    },

    isDirtyPath(rel) {
      return buffers.get(rel)?.dirty ?? false
    },

    async refreshBufferFromDisk(rel) {
      if (binaryBuffers.has(rel)) {
        const result = await api.file.readBinary(rel)
        binaryBuffers.set(rel, { data: result.data, mtime: result.mtime })
        if (get().path === rel) {
          set((state) => ({
            binaryData: result.data,
            binaryRev: state.binaryRev + 1,
            mtime: result.mtime,
            externalRev: state.externalRev + 1
          }))
        }
        return
      }
      if (!buffers.has(rel)) return
      const data = await api.file.read(rel)
      const buf = buffers.get(rel)
      if (!buf) return
      buf.content = data.content
      buf.savedContent = data.content
      buf.mtime = data.mtime
      buf.dirty = false
      buf.status = 'idle'
      if (get().path === rel) {
        set((state) => ({
          content: data.content,
          savedContent: data.content,
          mtime: data.mtime,
          dirty: false,
          status: 'idle',
          lastError: null,
          externalRev: state.externalRev + 1,
          tabs: updateTab(state.tabs, rel, { dirty: false, status: 'idle' })
        }))
      } else {
        set((state) => ({
          tabs: updateTab(state.tabs, rel, { dirty: false, status: 'idle' })
        }))
      }
    },

    async flushAll() {
      clearSaveTimer()
      for (const tab of get().tabs) {
        const buf = buffers.get(tab.path)
        if (!buf?.dirty) continue
        const result = await saveBuffer(tab.path)
        if (result === 'conflict' || result === 'error') return false
      }
      return true
    },

    closeFile() {
      clearSaveTimer()
      openSeq++
      buffers.clear()
      binaryBuffers.clear()
      set((state) => ({
        path: null,
        activeKind: 'markdown',
        binaryData: null,
        binaryRev: state.binaryRev + 1,
        content: '',
        savedContent: '',
        mtime: null,
        dirty: false,
        status: 'idle',
        lastError: null,
        revealLine: null,
        externalRev: state.externalRev + 1,
        tabs: []
      }))
    }
  }
})
