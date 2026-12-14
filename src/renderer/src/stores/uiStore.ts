import { create } from 'zustand'

export type Theme = 'light' | 'dark'
/** 用户在设置里选的主题；system 表示跟随系统 */
export type ThemePref = 'light' | 'dark' | 'system'
export type AccentKey = 'blue' | 'green' | 'clay' | 'violet' | 'slate'
export type Density = 'comfortable' | 'compact'
export type ViewMode = 'write' | 'split' | 'source'
export type DrawerTab = 'backlinks' | 'links' | 'ai' | 'graph' | 'toc'
export type MainView = 'editor' | 'graph' | 'chat'
export const DRAWER_TITLES: Record<DrawerTab, string> = {
  backlinks: '反向链接',
  links: '链接建议',
  ai: '学习教练',
  graph: '关系图谱',
  toc: '目录'
}
/** 设置弹窗的分类 */
export type SettingsSection = 'appearance' | 'editor' | 'ai' | 'vault' | 'about'

const STORAGE_KEY = 'lkb-ui-prefs'

interface UiPrefs {
  themePref: ThemePref
  accent: AccentKey
  density: Density
  editorFontSize: number
  viewMode: ViewMode
  sidebarOpen: boolean
  focusMode: boolean
  typewriter: boolean
  chatSplit: boolean
  chatSplitRatio: number
}

export const CHAT_SPLIT_MIN = 0.25
export const CHAT_SPLIT_MAX = 0.65

export const ACCENT_KEYS: AccentKey[] = ['blue', 'green', 'clay', 'violet', 'slate']
export const EDITOR_FONT_SIZES = [13, 14.5, 16, 18]

export function clampChatSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.42
  return Math.min(CHAT_SPLIT_MAX, Math.max(CHAT_SPLIT_MIN, ratio))
}

interface UiState extends UiPrefs {
  /** 实际生效的主题，供图谱画布等按色值取色的地方使用 */
  theme: Theme
  drawerTab: DrawerTab | null
  mainView: MainView
  settingsOpen: boolean
  settingsSection: SettingsSection
  init: () => void
  openSettings: (section?: SettingsSection) => void
  closeSettings: () => void
  setSettingsSection: (section: SettingsSection) => void
  setThemePref: (pref: ThemePref) => void
  toggleTheme: () => void
  setAccent: (accent: AccentKey) => void
  setDensity: (density: Density) => void
  setEditorFontSize: (size: number) => void
  setViewMode: (mode: ViewMode) => void
  toggleSidebar: () => void
  setDrawerTab: (tab: DrawerTab | null) => void
  toggleDrawer: (tab: DrawerTab) => void
  toggleFocus: () => void
  toggleTypewriter: () => void
  setMainView: (view: MainView) => void
  toggleChatSplit: () => void
  setChatSplit: (open: boolean) => void
  setChatSplitRatio: (ratio: number) => void
}

function systemTheme(): Theme {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

function loadPrefs(): UiPrefs {
  const fallback: UiPrefs = {
    themePref: 'system',
    accent: 'blue',
    density: 'comfortable',
    editorFontSize: 16,
    viewMode: 'write',
    sidebarOpen: true,
    focusMode: false,
    typewriter: false,
    chatSplit: false,
    chatSplitRatio: 0.42
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<UiPrefs> & { theme?: Theme }
    // 兼容旧版只存 theme 的偏好
    const themePref: ThemePref =
      parsed.themePref === 'dark' || parsed.themePref === 'light' || parsed.themePref === 'system'
        ? parsed.themePref
        : parsed.theme === 'dark' || parsed.theme === 'light'
          ? parsed.theme
          : fallback.themePref
    return {
      themePref,
      accent:
        parsed.accent && ACCENT_KEYS.includes(parsed.accent) ? parsed.accent : fallback.accent,
      density: parsed.density === 'compact' ? 'compact' : fallback.density,
      editorFontSize:
        typeof parsed.editorFontSize === 'number' &&
        parsed.editorFontSize >= 12 &&
        parsed.editorFontSize <= 22
          ? parsed.editorFontSize
          : fallback.editorFontSize,
      viewMode:
        parsed.viewMode === 'write' || parsed.viewMode === 'split' || parsed.viewMode === 'source'
          ? parsed.viewMode
          : fallback.viewMode,
      sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : fallback.sidebarOpen,
      focusMode: Boolean(parsed.focusMode),
      typewriter: Boolean(parsed.typewriter),
      chatSplit: Boolean(parsed.chatSplit),
      chatSplitRatio:
        typeof parsed.chatSplitRatio === 'number'
          ? clampChatSplitRatio(parsed.chatSplitRatio)
          : fallback.chatSplitRatio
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

function applyAccent(accent: AccentKey): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.accent = accent
  }
}

function applyDensity(density: Density): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.density = density
  }
}

function applyFontSize(size: number): void {
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--editor-font-size', `${size}px`)
  }
}

/** 按偏好解析出实际生效的浅/深主题 */
function resolveTheme(pref: ThemePref): Theme {
  return pref === 'system' ? systemTheme() : pref
}

function persist(state: UiState): void {
  const prefs: UiPrefs = {
    themePref: state.themePref,
    accent: state.accent,
    density: state.density,
    editorFontSize: state.editorFontSize,
    viewMode: state.viewMode,
    sidebarOpen: state.sidebarOpen,
    focusMode: state.focusMode,
    typewriter: state.typewriter,
    chatSplit: state.chatSplit,
    chatSplitRatio: state.chatSplitRatio
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // 存储不可用时仅丢失偏好记忆
  }
}

const initial = loadPrefs()
applyTheme(resolveTheme(initial.themePref))
applyAccent(initial.accent)
applyDensity(initial.density)
applyFontSize(initial.editorFontSize)

export const useUiStore = create<UiState>((set, get) => {
  const update = (patch: Partial<UiPrefs>): void => {
    set(patch)
    persist(get())
  }

  return {
    ...initial,
    theme: resolveTheme(initial.themePref),
    drawerTab: null,
    mainView: 'editor',
    settingsOpen: false,
    settingsSection: 'appearance',

    openSettings(section) {
      set({ settingsOpen: true, settingsSection: section ?? get().settingsSection })
    },

    closeSettings() {
      set({ settingsOpen: false })
    },

    setSettingsSection(section) {
      set({ settingsSection: section })
    },

    init() {
      applyTheme(resolveTheme(get().themePref))
      applyAccent(get().accent)
      applyDensity(get().density)
      applyFontSize(get().editorFontSize)
    },

    setThemePref(pref) {
      const theme = resolveTheme(pref)
      applyTheme(theme)
      set({ themePref: pref, theme })
      persist(get())
    },

    toggleTheme() {
      const theme = get().theme === 'dark' ? 'light' : 'dark'
      applyTheme(theme)
      update({ themePref: theme })
      set({ theme })
    },

    setAccent(accent) {
      applyAccent(accent)
      update({ accent })
    },

    setDensity(density) {
      applyDensity(density)
      update({ density })
    },

    setEditorFontSize(size) {
      applyFontSize(size)
      update({ editorFontSize: size })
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
    },

    toggleChatSplit() {
      update({ chatSplit: !get().chatSplit })
    },

    setChatSplit(open) {
      if (get().chatSplit === open) return
      update({ chatSplit: open })
    },

    setChatSplitRatio(ratio) {
      const next = clampChatSplitRatio(ratio)
      if (get().chatSplitRatio === next) return
      update({ chatSplitRatio: next })
    }
  }
})

/** 跟随系统主题时，监听系统深浅色变化并同步生效主题 */
export function watchSystemTheme(): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = (): void => {
    const state = useUiStore.getState()
    if (state.themePref !== 'system') return
    const theme = systemTheme()
    if (theme === state.theme) return
    applyTheme(theme)
    useUiStore.setState({ theme })
  }
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function initUiPrefs(): void {
  useUiStore.getState().init()
}
