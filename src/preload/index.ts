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
    tree: () => ipcRenderer.invoke(IPC.vaultTree)
  },
  file: {
    read: (rel) => ipcRenderer.invoke(IPC.fileRead, rel),
    write: (rel, content, baseMtime) => ipcRenderer.invoke(IPC.fileWrite, rel, content, baseMtime)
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
  events: {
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
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
