import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type Api } from '../shared/ipc'
import type {
  AiChunkEvent,
  AiDoneEvent,
  AiErrorEvent,
  FileChangedEvent,
  IndexUpdatedEvent
} from '../shared/types'

const api: Api = {
  vault: {
    current: () => ipcRenderer.invoke(IPC.vaultCurrent),
    open: () => ipcRenderer.invoke(IPC.vaultOpen),
    openPath: (root) => ipcRenderer.invoke(IPC.vaultOpenPath, root),
    recent: () => ipcRenderer.invoke(IPC.vaultRecent),
    getSession: (root) => ipcRenderer.invoke(IPC.vaultSessionGet, root),
    saveSession: (root, session) => ipcRenderer.invoke(IPC.vaultSessionSave, root, session),
    tree: () => ipcRenderer.invoke(IPC.vaultTree),
    create: (request) => ipcRenderer.invoke(IPC.vaultCreate, request),
    pickDir: () => ipcRenderer.invoke(IPC.vaultPickDir),
    updateMeta: (meta) => ipcRenderer.invoke(IPC.vaultUpdateMeta, meta)
  },
  file: {
    read: (rel) => ipcRenderer.invoke(IPC.fileRead, rel),
    readBinary: (rel) => ipcRenderer.invoke(IPC.fileReadBinary, rel),
    createBinary: (rel, data) => ipcRenderer.invoke(IPC.fileCreateBinary, rel, data),
    readAny: (rel) => ipcRenderer.invoke(IPC.fileReadAny, rel),
    backup: (rel) => ipcRenderer.invoke(IPC.fileBackup, rel),
    writeBinary: (rel, data, baseMtime) =>
      ipcRenderer.invoke(IPC.fileWriteBinary, rel, data, baseMtime),
    systemFont: () => ipcRenderer.invoke(IPC.fileSystemFont),
    write: (rel, content, baseMtime) => ipcRenderer.invoke(IPC.fileWrite, rel, content, baseMtime),
    create: (rel, content) => ipcRenderer.invoke(IPC.fileCreate, rel, content),
    mkdir: (rel) => ipcRenderer.invoke(IPC.fileMkdir, rel),
    rename: (rel, newName, updateLinks) =>
      ipcRenderer.invoke(IPC.fileRename, rel, newName, updateLinks),
    move: (rel, targetDir, updateLinks) =>
      ipcRenderer.invoke(IPC.fileMove, rel, targetDir, updateLinks),
    trash: (rel) => ipcRenderer.invoke(IPC.fileTrash, rel),
    relocateImpact: (rel, kind) => ipcRenderer.invoke(IPC.fileRelocateImpact, rel, kind)
  },
  templates: {
    list: () => ipcRenderer.invoke(IPC.templateList)
  },
  links: {
    backlinks: (rel) => ipcRenderer.invoke(IPC.linksBacklinks, rel),
    titles: () => ipcRenderer.invoke(IPC.linksTitles),
    resolve: (sourceRel, target) => ipcRenderer.invoke(IPC.linksResolve, sourceRel, target),
    graph: (rel, depth) => ipcRenderer.invoke(IPC.linksGraph, rel, depth),
    fullGraph: () => ipcRenderer.invoke(IPC.linksFullGraph)
  },
  search: {
    query: (query) => ipcRenderer.invoke(IPC.searchQuery, query)
  },
  review: {
    dailyCandidates: () => ipcRenderer.invoke(IPC.reviewDailyCandidates)
  },
  plugins: {
    list: () => ipcRenderer.invoke(IPC.pluginsList),
    read: (slug) => ipcRenderer.invoke(IPC.pluginsRead, slug),
    toggle: (slug, enabled) => ipcRenderer.invoke(IPC.pluginsToggle, slug, enabled),
    create: (markdown) => ipcRenderer.invoke(IPC.pluginsCreate, markdown),
    draft: (request) => ipcRenderer.invoke(IPC.pluginsDraft, request),
    uninstall: (slug) => ipcRenderer.invoke(IPC.pluginsUninstall, slug),
    testRun: (request) => ipcRenderer.invoke(IPC.pluginsTestRun, request)
  },
  import: {
    pick: () => ipcRenderer.invoke(IPC.importPick)
  },
  chatSessions: {
    load: (root) => ipcRenderer.invoke(IPC.chatSessionsLoad, root),
    save: (root, sessions) => ipcRenderer.invoke(IPC.chatSessionsSave, root, sessions)
  },
  ai: {
    status: () => ipcRenderer.invoke(IPC.aiStatus),
    setKey: (key) => ipcRenderer.invoke(IPC.aiSetKey, key),
    configInfo: () => ipcRenderer.invoke(IPC.aiConfigInfo),
    openConfig: () => ipcRenderer.invoke(IPC.aiOpenConfig),
    generatePath: (scopeDir) => ipcRenderer.invoke(IPC.aiGeneratePath, scopeDir),
    chat: (request) => ipcRenderer.invoke(IPC.aiChat, request),
    draftNote: (request) => ipcRenderer.invoke(IPC.aiDraftNote, request),
    suggestLinks: (request) => ipcRenderer.invoke(IPC.aiSuggestLinks, request),
    generateQuiz: (request) => ipcRenderer.invoke(IPC.aiGenerateQuiz, request),
    gradeQuiz: (request) => ipcRenderer.invoke(IPC.aiGradeQuiz, request),
    feynman: (request) => ipcRenderer.invoke(IPC.aiFeynman, request),
    synthesize: (request) => ipcRenderer.invoke(IPC.aiSynthesize, request),
    summarizeDoc: (request) => ipcRenderer.invoke(IPC.aiSummarizeDoc, request),
    generatePpt: (request) => ipcRenderer.invoke(IPC.aiGeneratePpt, request),
    usageReport: () => ipcRenderer.invoke(IPC.aiUsageReport),
    folderLinksPreview: (dir) => ipcRenderer.invoke(IPC.aiFolderLinksPreview, dir),
    folderLinksApply: (request) => ipcRenderer.invoke(IPC.aiFolderLinksApply, request),
    folderLinksUndo: () => ipcRenderer.invoke(IPC.aiFolderLinksUndo),
    folderLinksUndoInfo: () => ipcRenderer.invoke(IPC.aiFolderLinksUndoInfo),
    fileOpsPlan: (request) => ipcRenderer.invoke(IPC.aiFileOpsPlan, request),
    fileOpsApply: (request) => ipcRenderer.invoke(IPC.aiFileOpsApply, request),
    fileOpsUndo: () => ipcRenderer.invoke(IPC.aiFileOpsUndo),
    abort: (requestId) => ipcRenderer.invoke(IPC.aiAbort, requestId),
    events: {
      onChunk: (cb) => {
        const handler = (_event: IpcRendererEvent, payload: AiChunkEvent): void => cb(payload)
        ipcRenderer.on(IPC.evtAiChunk, handler)
        return () => ipcRenderer.removeListener(IPC.evtAiChunk, handler)
      },
      onDone: (cb) => {
        const handler = (_event: IpcRendererEvent, payload: AiDoneEvent): void => cb(payload)
        ipcRenderer.on(IPC.evtAiDone, handler)
        return () => ipcRenderer.removeListener(IPC.evtAiDone, handler)
      },
      onError: (cb) => {
        const handler = (_event: IpcRendererEvent, payload: AiErrorEvent): void => cb(payload)
        ipcRenderer.on(IPC.evtAiError, handler)
        return () => ipcRenderer.removeListener(IPC.evtAiError, handler)
      }
    }
  },
  toc: {
    generate: (request) => ipcRenderer.invoke(IPC.tocGenerate, request)
  },
  events: {
    append: (request) => ipcRenderer.invoke(IPC.eventsAppend, request),
    query: (options) => ipcRenderer.invoke(IPC.eventsQuery, options),
    onTreeChanged: (cb) => {
      const handler = (): void => cb()
      ipcRenderer.on(IPC.evtTreeChanged, handler)
      return () => ipcRenderer.removeListener(IPC.evtTreeChanged, handler)
    },
    onFileChanged: (cb) => {
      const handler = (_event: IpcRendererEvent, payload: FileChangedEvent): void => cb(payload)
      ipcRenderer.on(IPC.evtFileChanged, handler)
      return () => ipcRenderer.removeListener(IPC.evtFileChanged, handler)
    },
    onIndexUpdated: (cb) => {
      const handler = (_event: IpcRendererEvent, payload: IndexUpdatedEvent): void => cb(payload)
      ipcRenderer.on(IPC.evtIndexUpdated, handler)
      return () => ipcRenderer.removeListener(IPC.evtIndexUpdated, handler)
    },
    onPluginsChanged: (cb) => {
      const handler = (): void => cb()
      ipcRenderer.on(IPC.evtPluginsChanged, handler)
      return () => ipcRenderer.removeListener(IPC.evtPluginsChanged, handler)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
