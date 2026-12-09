import { create } from 'zustand'
import type {
  AiChatMessage,
  AiChunkEvent,
  AiCoachNode,
  AiDoneEvent,
  AiErrorEvent,
  AiUsageReport
} from '@shared/types'
import { api } from '../api'
import { useAiStore } from './aiStore'
import { useDocStore } from './docStore'
import { usePluginStore } from './pluginStore'

export type ChatScope = 'note' | 'folder' | 'vault'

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
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export const useChatPageStore = create<ChatPageState>((set, get) => ({
  scope: 'folder',
  allowFileOps: false,
  messages: [],
  streamingText: '',
  streaming: false,
  planning: false,
  requestId: null,
  error: null,
  usage: null,

  setScope(scope) {
    if (get().scope === scope) return
    if (get().streaming) get().stop()
    set({
      scope,
      messages: [],
      streamingText: '',
      streaming: false,
      planning: false,
      requestId: null,
      error: null
    })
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
        void get().loadUsage()
      } catch (err) {
        if (!get().planning) return
        set({ planning: false, error: errorText(err) })
      }
      return
    }

    set({ messages: nextMessages, streaming: true, streamingText: '', requestId, error: null })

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
  },

  resetForVault() {
    const { streaming, requestId } = get()
    if (streaming && requestId) void api.ai.abort(requestId).catch(() => undefined)
    set({
      messages: [],
      streamingText: '',
      streaming: false,
      planning: false,
      requestId: null,
      error: null,
      usage: null
    })
  }
}))
