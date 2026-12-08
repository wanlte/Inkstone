import { create } from 'zustand'
import type { AiLinkSuggestion } from '@shared/types'
import { findUnlinkedMentions, type MentionSuggestion } from '@shared/link-mentions'
import { api } from '../api'
import { getTitlesSync } from '../lib/titles'
import {
  appendToRelatedSection,
  insertAtCursor,
  replaceFirstUnlinkedOccurrence
} from '../lib/editor-bridge'
import { useAiStore } from './aiStore'
import { useDocStore } from './docStore'

interface LinkState {
  local: MentionSuggestion[]
  aiLoading: boolean
  aiError: string | null
  aiAnalyzed: boolean
  aiRelated: AiLinkSuggestion[]
  refreshLocal: () => void
  reset: () => void
  analyzeAi: () => Promise<void>
  insertMention: (suggestion: MentionSuggestion) => void
  insertRelated: (suggestion: AiLinkSuggestion) => void
}

export const useLinkStore = create<LinkState>((set, get) => ({
  local: [],
  aiLoading: false,
  aiError: null,
  aiAnalyzed: false,
  aiRelated: [],

  refreshLocal() {
    const { path, content } = useDocStore.getState()
    if (!path) {
      set({ local: [] })
      return
    }
    set({ local: findUnlinkedMentions(content, getTitlesSync(), path) })
  },

  reset() {
    set({ local: [], aiLoading: false, aiError: null, aiAnalyzed: false, aiRelated: [] })
  },

  async analyzeAi() {
    const { path, content } = useDocStore.getState()
    if (!path || get().aiLoading) return

    let status = useAiStore.getState().status
    if (!status) {
      try {
        status = await api.ai.status()
        useAiStore.setState({ status })
      } catch {
        set({ aiError: 'AI 服务未就绪，请稍后重试' })
        return
      }
    }
    if (!status.hasKey) {
      set({ aiError: '请先在「学习」面板配置 DeepSeek API Key', aiAnalyzed: false })
      return
    }

    set({ aiLoading: true, aiError: null })
    try {
      const result = await api.ai.suggestLinks({ rel: path, content })
      const related = result.related.filter(
        (item) =>
          !content.includes(`[[${item.title}]]`) &&
          !content.includes(`[[${item.path.replace(/\.md$/i, '')}]]`)
      )
      if (useDocStore.getState().path !== path) return
      set({ aiLoading: false, aiAnalyzed: true, aiRelated: related })
    } catch (err) {
      if (useDocStore.getState().path !== path) return
      set({
        aiLoading: false,
        aiAnalyzed: false,
        aiError: err instanceof Error ? err.message : String(err)
      })
    }
  },

  insertMention(suggestion) {
    const linkText = `[[${suggestion.title}]]`
    if (!replaceFirstUnlinkedOccurrence(suggestion.title, linkText)) {
      insertAtCursor(linkText)
    }
    get().refreshLocal()
  },

  insertRelated(suggestion) {
    appendToRelatedSection(suggestion.title)
    set((state) => ({ aiRelated: state.aiRelated.filter((item) => item.path !== suggestion.path) }))
  }
}))
