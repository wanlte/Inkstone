import { create } from 'zustand'
import type {
  AiChatMessage,
  AiChunkEvent,
  AiCoachNode,
  AiDoneEvent,
  AiErrorEvent,
  AiUsageReport,
  ChatSessionRecord
} from '@shared/types'
import { api } from '../api'
import { useAiStore } from './aiStore'
import { useDocStore } from './docStore'
import { usePluginStore } from './pluginStore'

export type ChatScope = 'note' | 'folder' | 'vault'

const MAX_SESSIONS = 50

export function dirOf(rel: string): string {
  return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
}

export function baseTitle(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

export function folderScopeDir(): string {
  const active = useDocStore.getState().path
  if (active) return dirOf(active)
  return useAiStore.getState().scopeDir
}

function sessionTitle(messages: AiChatMessage[]): string {
  const first = messages.find((message) => message.role === 'user')?.content ?? ''
  const cleaned = first.replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned.slice(0, 24) : '新对话'
}

interface ChatPageState {
  scope: ChatScope
  allowFileOps: boolean
  messages: AiChatMessage[]
  streamingText: string
  streaming: boolean
  planning: boolean
  requestId: string | null
  error: string | null
  usage: AiUsageReport | null
  vaultRoot: string | null
  sessions: ChatSessionRecord[]
  activeId: string | null
  createdAt: number
  setScope: (scope: ChatScope) => void
  setAllowFileOps: (allow: boolean) => void
  send: (text: string) => Promise<void>
  stop: () => void
  handleChunk: (event: AiChunkEvent) => void
  handleDone: (event: AiDoneEvent) => void
  handleError: (event: AiErrorEvent) => void
  loadUsage: () => Promise<void>
  clear: () => void
  resetForVault: () => void
  initSessions: (root: string) => Promise<void>
  newSession: () => void
  switchSession: (id: string) => void
  deleteSession: (id: string) => void
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export const useChatPageStore = create<ChatPageState>((set, get) => {
  /** 把当前工作区同步进会话列表并落盘；空会话不保留 */
  const commit = (): void => {
    const { vaultRoot, activeId, messages, scope, sessions, createdAt } = get()
    if (!vaultRoot) return
    let next = sessions
    if (messages.length > 0) {
      const id = activeId ?? crypto.randomUUID()
      const existing = sessions.find((session) => session.id === id)
      const record: ChatSessionRecord = {
        id,
        title: sessionTitle(messages),
        scope,
        messages,
        createdAt: existing?.createdAt ?? createdAt,
        updatedAt: Date.now()
      }
      next = [record, ...sessions.filter((session) => session.id !== id)].slice(0, MAX_SESSIONS)
      set({ activeId: id, sessions: next })
    } else if (activeId) {
      next = sessions.filter((session) => session.id !== activeId)
      set({ activeId: null, sessions: next })
    } else {
      return
    }
    void api.chatSessions.save(vaultRoot, next).catch(() => undefined)
  }

  const abortActive = (): void => {
    const { streaming, requestId } = get()
    if (streaming && requestId) void api.ai.abort(requestId).catch(() => undefined)
  }

  const blankWorking = (): Partial<ChatPageState> => ({
    activeId: null,
    messages: [],
    createdAt: Date.now(),
    streamingText: '',
    streaming: false,
    planning: false,
    requestId: null,
    error: null
  })

  return {
    scope: 'folder',
    allowFileOps: false,
    messages: [],
    streamingText: '',
    streaming: false,
    planning: false,
    requestId: null,
    error: null,
    usage: null,
    vaultRoot: null,
    sessions: [],
    activeId: null,
    createdAt: Date.now(),

    setScope(scope) {
      if (get().scope === scope) return
      abortActive()
      // 已有对话内容时保留为历史会话，再开新会话
      commit()
      set({ ...blankWorking(), scope })
    },

    setAllowFileOps(allow) {
      if (get().streaming || get().planning) return
      set({ allowFileOps: allow, error: null })
    },

    async send(text) {
      const trimmed = text.trim()
      const { streaming, planning, messages, scope, allowFileOps } = get()
      if (!trimmed || streaming || planning) return

      if (!useAiStore.getState().status?.hasKey) {
        set({ error: '请先在「学习」面板配置 DeepSeek API Key' })
        return
      }

      let scopeDir = ''
      let node: AiCoachNode | null = null

      if (scope === 'note') {
        const active = useDocStore.getState().path
        if (!active) {
          set({ error: '当前没有打开笔记，请先打开一篇笔记或切换到其他范围' })
          return
        }
        node = { title: baseTitle(active), notePath: active }
        scopeDir = dirOf(active)
      } else if (scope === 'folder') {
        scopeDir = folderScopeDir()
      }

      if (allowFileOps) {
        if (useDocStore.getState().dirty) await useDocStore.getState().save()
      } else if (scope !== 'vault' && useDocStore.getState().dirty) {
        await useDocStore.getState().save()
      }

      const requestId = crypto.randomUUID()
      const nextMessages: AiChatMessage[] = [...messages, { role: 'user', content: trimmed }]
      const plugin = usePluginStore.getState().activeSlug ?? undefined

      if (allowFileOps) {
        set({ messages: nextMessages, planning: true, error: null })
        commit()
        try {
          const result = await api.ai.fileOpsPlan({ scopeDir, node, messages: nextMessages })
          if (!get().planning) return
          const content =
            result.rejected > 0
              ? `${result.reply}\n\n（另有 ${result.rejected} 项改动因越界或无效被忽略）`
              : result.reply
          set((state) => ({
            planning: false,
            messages: [
              ...state.messages,
              {
                role: 'assistant' as const,
                content,
                ...(result.sources.length > 0 ? { sources: result.sources } : {}),
                ...(result.operations.length > 0 ? { fileOps: result.operations } : {}),
                ...(result.usage ? { usage: result.usage } : {})
              }
            ]
          }))
          commit()
          void get().loadUsage()
        } catch (err) {
          if (!get().planning) return
          set({ planning: false, error: errorText(err) })
        }
        return
      }

      set({ messages: nextMessages, streaming: true, streamingText: '', requestId, error: null })
      commit()

      try {
        await api.ai.chat({
          requestId,
          scopeDir,
          node,
          messages: nextMessages,
          mode: 'qa',
          ...(plugin ? { plugin } : {})
        })
      } catch (err) {
        if (get().requestId !== requestId) return
        set({
          streaming: false,
          requestId: null,
          streamingText: '',
          error: errorText(err)
        })
      }
    },

    stop() {
      const { requestId } = get()
      if (requestId) void api.ai.abort(requestId)
    },

    handleChunk(event) {
      if (event.requestId !== get().requestId) return
      set((state) => ({ streamingText: state.streamingText + event.delta }))
    },

    handleDone(event) {
      if (event.requestId !== get().requestId) return
      const { streamingText } = get()
      const content = streamingText || (event.aborted ? '' : '（AI 没有返回内容）')
      const messages = content
        ? [
            ...get().messages,
            {
              role: 'assistant' as const,
              content,
              ...(event.sources && event.sources.length > 0 ? { sources: event.sources } : {}),
              ...(event.citations ? { citations: event.citations } : {}),
              ...(event.usage ? { usage: event.usage } : {})
            }
          ]
        : get().messages
      set({ messages, streamingText: '', streaming: false, requestId: null })
      commit()
      void get().loadUsage()
    },

    handleError(event) {
      if (event.requestId !== get().requestId) return
      set({ streaming: false, requestId: null, streamingText: '', error: event.message })
    },

    async loadUsage() {
      try {
        set({ usage: await api.ai.usageReport() })
      } catch {
        // 用量统计失败不影响对话
      }
    },

    clear() {
      set({ messages: [], streamingText: '', error: null })
      commit()
    },

    resetForVault() {
      abortActive()
      // 先用旧库根路径把当前会话落盘，再清空工作区
      commit()
      set({
        ...blankWorking(),
        vaultRoot: null,
        sessions: [],
        usage: null
      })
    },

    async initSessions(root) {
      const sessions = await api.chatSessions.load(root).catch(() => [])
      // 加载期间可能又切换了库
      if (get().vaultRoot !== null && get().vaultRoot !== root) return
      const latest = sessions[0] ?? null
      set({
        vaultRoot: root,
        sessions,
        activeId: latest?.id ?? null,
        scope: latest?.scope ?? get().scope,
        messages: latest?.messages ?? [],
        createdAt: latest?.createdAt ?? Date.now(),
        streamingText: '',
        streaming: false,
        planning: false,
        requestId: null,
        error: null
      })
    },

    newSession() {
      abortActive()
      commit()
      set({ ...blankWorking() })
    },

    switchSession(id) {
      const target = get().sessions.find((session) => session.id === id)
      if (!target || id === get().activeId) return
      abortActive()
      commit()
      set({
        activeId: target.id,
        scope: target.scope,
        messages: target.messages,
        createdAt: target.createdAt,
        streamingText: '',
        streaming: false,
        planning: false,
        requestId: null,
        error: null
      })
    },

    deleteSession(id) {
      const { sessions, activeId, vaultRoot } = get()
      const next = sessions.filter((session) => session.id !== id)
      if (id === activeId) {
        abortActive()
        set({ ...blankWorking(), sessions: next })
      } else {
        set({ sessions: next })
      }
      if (vaultRoot) void api.chatSessions.save(vaultRoot, next).catch(() => undefined)
    }
  }
})