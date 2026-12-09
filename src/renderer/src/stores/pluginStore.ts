import { create } from 'zustand'
import type {
  PluginDraftRequest,
  PluginDraftResult,
  PluginSummary,
  PluginTestRequest,
  PluginTestResult
} from '@shared/types'
import type { VaultEvent } from '@shared/vault-events'
import { api } from '../api'

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

interface PluginState {
  plugins: PluginSummary[]
  activeSlug: string | null
  events: VaultEvent[]
  eventSource: string | null
  loading: boolean
  eventsLoading: boolean
  error: string | null
  load: () => Promise<void>
  setActive: (slug: string | null) => void
  toggle: (slug: string, enabled: boolean) => Promise<void>
  create: (markdown: string) => Promise<PluginSummary>
  draft: (request: PluginDraftRequest) => Promise<PluginDraftResult>
  testRun: (request: PluginTestRequest) => Promise<PluginTestResult>
  uninstall: (slug: string) => Promise<void>
  loadEvents: () => Promise<void>
  setEventSource: (source: string | null) => Promise<void>
  clearError: () => void
  reset: () => void
}

export const usePluginStore = create<PluginState>((set, get) => ({
  plugins: [],
  activeSlug: null,
  events: [],
  eventSource: null,
  loading: false,
  eventsLoading: false,
  error: null,

  async load() {
    set({ loading: true })
    try {
      const plugins = await api.plugins.list()
      const promptPlugins = plugins.filter(
        (plugin) => plugin.kind === 'prompt' && plugin.enabled && plugin.valid
      )
      const { activeSlug } = get()
      set({
        plugins,
        loading: false,
        activeSlug: activeSlug && promptPlugins.some((p) => p.slug === activeSlug) ? activeSlug : null
      })
    } catch (err) {
      set({ plugins: [], loading: false, error: errorText(err) })
    }
  },

  setActive(slug) {
    set({ activeSlug: slug })
  },

  async toggle(slug, enabled) {
    try {
      await api.plugins.toggle(slug, enabled)
      await get().load()
    } catch (err) {
      set({ error: errorText(err) })
    }
  },

  async create(markdown) {
    const summary = await api.plugins.create(markdown)
    await get().load()
    return summary
  },

  draft(request) {
    return api.plugins.draft(request)
  },

  testRun(request) {
    return api.plugins.testRun(request)
  },

  async uninstall(slug) {
    try {
      await api.plugins.uninstall(slug)
      const { activeSlug } = get()
      if (activeSlug === slug) set({ activeSlug: null })
      await get().load()
    } catch (err) {
      set({ error: errorText(err) })
    }
  },

  async loadEvents() {
    set({ eventsLoading: true })
    try {
      const { eventSource } = get()
      const events = await api.events.query({
        limit: 100,
        ...(eventSource ? { source: eventSource } : {})
      })
      set({ events, eventsLoading: false })
    } catch (err) {
      set({ eventsLoading: false, error: errorText(err) })
    }
  },

  async setEventSource(source) {
    set({ eventSource: source })
    await get().loadEvents()
  },

  clearError() {
    set({ error: null })
  },

  reset() {
    set({
      plugins: [],
      activeSlug: null,
      events: [],
      eventSource: null,
      loading: false,
      eventsLoading: false,
      error: null
    })
  }
}))
