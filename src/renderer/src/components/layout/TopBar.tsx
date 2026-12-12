import { useEffect, useRef, useState } from 'react'
import type { VaultInfo, VaultRecent } from '@shared/types'
import { useChatPageStore } from '../../stores/chatPageStore'
import { useDocStore } from '../../stores/docStore'
import { useUiStore, type DrawerTab } from '../../stores/uiStore'
import { VaultTable } from '../vault/VaultDialogs'

function PanelIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M6 3v10" />
    </svg>
  )
}

function SearchIcon(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="7" cy="7" r="4.2" />
      <path d="m10.2 10.2 3 3" />
    </svg>
  )
}

function GraphIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <circle cx="8" cy="8" r="2.2" />
      <circle cx="3" cy="3.5" r="1.6" />
      <circle cx="13" cy="4" r="1.6" />
      <circle cx="4" cy="13" r="1.6" />
      <path d="M4.4 4.6 6.4 6.6M11.7 5 9.6 6.6M5.2 11.9 6.8 9.7" />
    </svg>
  )
}

function ChatIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" strokeLinejoin="round" />
      <path d="M5 6.5h6M5 8.5h4" />
    </svg>
  )
}

function SplitChatIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M8.5 3v10" />
      <path d="M10.5 6h2M10.5 8h2M4 6h2.5M4 8h2.5M4 10h1.5" />
    </svg>
  )
}

function ThemeIcon({ theme }: { theme: 'light' | 'dark' }): React.JSX.Element {
  if (theme === 'dark') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
      </svg>
    )
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M13.4 9.6A5.8 5.8 0 0 1 6.4 2.6a5.8 5.8 0 1 0 7 7Z" />
    </svg>
  )
}

function SettingsIcon(): React.JSX.Element {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35">
      <circle cx="8" cy="8" r="2.1" />
      <path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1" />
    </svg>
  )
}

function ToolsIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M10 3v10" />
      <path d="M4.2 6h3.2M4.2 8.2h2.4M4.2 10.4h3.2" />
    </svg>
  )
}

const DRAWER_ITEMS: { value: DrawerTab; label: string }[] = [
  { value: 'backlinks', label: '反向链接' },
  { value: 'links', label: '链接建议' },
  { value: 'ai', label: '学习教练' },
  { value: 'graph', label: '关系图谱' }
]

interface Props {
  info: VaultInfo | null
  recent: VaultRecent[]
  onOpenVault: () => void
  onOpenRecent: (root: string) => void
  onOpenQuickOpen: () => void
  onNewVault: () => void
  onEditInfo: () => void
  onOpenSettings: () => void
}

export function TopBar({
  info,
  recent,
  onOpenVault,
  onOpenRecent,
  onOpenQuickOpen,
  onNewVault,
  onEditInfo,
  onOpenSettings
}: Props): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const toolsRef = useRef<HTMLDivElement>(null)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const drawerTab = useUiStore((s) => s.drawerTab)
  const toggleDrawer = useUiStore((s) => s.toggleDrawer)
  const theme = useUiStore((s) => s.theme)
  const toggleTheme = useUiStore((s) => s.toggleTheme)
  const mainView = useUiStore((s) => s.mainView)
  const setMainView = useUiStore((s) => s.setMainView)
  const chatSplit = useUiStore((s) => s.chatSplit)
  const splitActive = chatSplit && mainView === 'editor'

  const toggleSplitChat = (): void => {
    if (splitActive) {
      useUiStore.getState().setChatSplit(false)
      return
    }
    setMainView('editor')
    useUiStore.getState().setChatSplit(true)
    const chat = useChatPageStore.getState()
    if (
      useDocStore.getState().path &&
      chat.scope !== 'note' &&
      chat.messages.length === 0 &&
      !chat.streaming &&
      !chat.planning
    ) {
      chat.setScope('note')
    }
  }

  useEffect(() => {
    if (!menuOpen) return
    const onMouseDown = (event: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [menuOpen])

  useEffect(() => {
    if (!toolsOpen) return
    const onMouseDown = (event: MouseEvent): void => {
      if (toolsRef.current && !toolsRef.current.contains(event.target as Node)) setToolsOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setToolsOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [toolsOpen])

  return (
    <header className="topbar">
      {info && (
        <button
          className={`icon-btn ${sidebarOpen ? 'active' : ''}`}
          title={sidebarOpen ? '收起侧栏' : '展开侧栏'}
          aria-label={sidebarOpen ? '收起侧栏' : '展开侧栏'}
          onClick={toggleSidebar}
        >
          <PanelIcon />
        </button>
      )}
      <span className="title">本地知识库</span>
      <div className="vault-switch" ref={menuRef}>
        {info ? (
          <button
            className={`vault-path ${menuOpen ? 'active' : ''}`}
            title={info.root}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="vault-name">{info.name}</span>
            <span className="vault-caret">▾</span>
          </button>
        ) : (
          <span className="vault-path">未打开文件夹</span>
        )}
        {menuOpen && info && (
          <div className="vault-menu">
            <div className="vault-menu-label">已有知识库</div>
            <VaultTable
              recent={recent}
              activeRoot={info.root}
              onPick={(root) => {
                setMenuOpen(false)
                onOpenRecent(root)
              }}
            />
            <div className="vault-menu-sep" />
            <div className="vault-menu-actions">
              <button
                className="vault-menu-action"
                onClick={() => {
                  setMenuOpen(false)
                  onNewVault()
                }}
              >
                新建知识库…
              </button>
              <button
                className="vault-menu-action"
                onClick={() => {
                  setMenuOpen(false)
                  onEditInfo()
                }}
              >
                当前库信息…
              </button>
              <button
                className="vault-menu-action"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenVault()
                }}
              >
                打开其他文件夹…
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="topbar-center">
        {info && (
          <button
            className="topbar-search"
            onClick={onOpenQuickOpen}
            title="快速打开（Ctrl+K）"
          >
            <SearchIcon />
            <span className="topbar-search-text">搜索笔记、标签或链接…</span>
            <kbd>Ctrl K</kbd>
          </button>
        )}
      </div>

      {info && (
        <div className="topbar-right">
          <button
            className={`ai-btn ${mainView === 'chat' ? 'active' : ''}`}
            title="打开 AI 对话（全屏）"
            onClick={() => {
              if (mainView === 'chat') {
                setMainView('editor')
              } else {
                useUiStore.getState().setChatSplit(false)
                setMainView('chat')
              }
            }}
          >
            <ChatIcon />
            <span>AI 对话</span>
          </button>
          <button
            className={`icon-btn ${splitActive ? 'active' : ''}`}
            title={splitActive ? '关闭并排对话' : '并排对话：左侧编辑笔记，右侧 AI 对话'}
            aria-label={splitActive ? '关闭并排对话' : '开启并排对话'}
            onClick={toggleSplitChat}
          >
            <SplitChatIcon />
          </button>
          <button
            className={`icon-btn ${mainView === 'graph' ? 'active' : ''}`}
            title="全库知识图谱"
            aria-label="全库知识图谱"
            onClick={() => setMainView(mainView === 'graph' ? 'editor' : 'graph')}
          >
            <GraphIcon />
          </button>
          <div className="tools-switch" ref={toolsRef}>
            <button
              className={`tool-btn ${toolsOpen ? 'active' : ''}`}
              title="面板工具：反链、链接建议、学习教练、关系图谱"
              aria-haspopup="menu"
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen((open) => !open)}
            >
              <ToolsIcon />
              <span>工具</span>
              <span className="tool-caret">▾</span>
            </button>
            {toolsOpen && (
              <div className="tools-menu" role="menu">
                {DRAWER_ITEMS.map((item) => (
                  <button
                    key={item.value}
                    role="menuitemradio"
                    aria-checked={drawerTab === item.value}
                    className={drawerTab === item.value ? 'active' : ''}
                    onClick={() => {
                      toggleDrawer(item.value)
                      setToolsOpen(false)
                    }}
                  >
                    {item.label}
                    {drawerTab === item.value && <span className="tools-tick">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <button
        className="icon-btn"
        title={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'}
        aria-label={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'}
        onClick={toggleTheme}
      >
        <ThemeIcon theme={theme} />
      </button>
      <button className="icon-btn" title="设置" aria-label="设置" onClick={onOpenSettings}>
        <SettingsIcon />
      </button>
      {!info && <button onClick={onOpenVault}>打开文件夹</button>}
    </header>
  )
}
