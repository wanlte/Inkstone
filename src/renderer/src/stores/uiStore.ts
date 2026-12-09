import { create } from 'zustand'

export type Theme = 'light' | 'dark'
export type ViewMode = 'write' | 'split' | 'source'
export type DrawerTab = 'backlinks' | 'links' | 'ai' | 'graph'
export type MainView = 'editor' | 'graph' | 'chat'

const STORAGE_KEY = 'lkb-ui-prefs'

interface UiPrefs {
  theme: Theme
  viewMode: ViewMode
  sidebarOpen: boolean
  focusMode: boolean
  typewriter: boolean
}

interface UiState extends UiPrefs {
  drawerTab: DrawerTab | null
  mainView: MainView
  init: () => void
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  setViewMode: (mode: ViewMode) => void
  toggleSidebar: () => void
  setDrawerTab: (tab: DrawerTab | null) => void
  toggleDrawer: (tab: DrawerTab) => void
  toggleFocus: () => void
  toggleTypewriter: () => void
  setMainView: (view: MainView) => void
}

function systemTheme(): Theme {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

function loadPrefs(): UiPrefs {
  const fallback: UiPrefs = {
    theme: systemTheme(),
    viewMode: 'write',
    sidebarOpen: true,
    focusMode: false,
    typewriter: false
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<UiPrefs>
    return {
      theme: parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : fallback.theme,
      viewMode:
        parsed.viewMode === 'write' || parsed.viewMode === 'split' || parsed.viewMode === 'source'
          ? parsed.viewMode
          : fallback.viewMode,
      sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : fallback.sidebarOpen,
      focusMode: Boolean(parsed.focusMode),
      typewriter: Boolean(parsed.typewriter)
    }
  } catch {
    return fallback
  }
}

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme
  }
}

function persist(state: UiState): void {
  const prefs: UiPrefs = {
    theme: state.theme,
    viewMode: state.viewMode,
    sidebarOpen: state.sidebarOpen,
    focusMode: state.focusMode,
    typewriter: state.typewriter
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // 存储不可用时仅丢失偏好记忆
  }
}

const initial = loadPrefs()
applyTheme(initial.theme)

export const useUiStore = create<UiState>((set, get) => {
  const update = (patch: Partial<UiPrefs>): void => {
    set(patch)
    persist(get())
  }

  return {
    ...initial,
    drawerTab: null,
    mainView: 'editor',

    init() {
      applyTheme(get().theme)
    },

    setTheme(theme) {
      applyTheme(theme)
      update({ theme })
    },

    toggleTheme() {
      const theme = get().theme === 'dark' ? 'light' : 'dark'
      applyTheme(theme)
      update({ theme })
    },

    setViewMode(mode) {
      update({ viewMode: mode })
    },

    toggleSidebar() {
      update({ sidebarOpen: !get().sidebarOpen })
    },

    setDrawerTab(tab) {
      set({ drawerTab: tab })
    },

    toggleDrawer(tab) {
      set((state) => ({ drawerTab: state.drawerTab === tab ? null : tab }))
    },

    toggleFocus() {
      update({ focusMode: !get().focusMode })
    },

    toggleTypewriter() {
      update({ typewriter: !get().typewriter })
    },

    setMainView(view) {
      set({ mainView: view })
    }
  }
})

export function initUiPrefs(): void {
  useUiStore.getState().init()
}
