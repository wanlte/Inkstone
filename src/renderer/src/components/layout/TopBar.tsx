import type { VaultInfo } from '@shared/types'
import { useUiStore } from '../../stores/uiStore'

function PanelIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M6 3v10" />
    </svg>
  )
}

function SearchIcon(): React.JSX.Element {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="7" cy="7" r="4.2" />
      <path d="m10.2 10.2 3 3" />
    </svg>
  )
}

function GraphIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <circle cx="8" cy="8" r="2.2" />
      <circle cx="3" cy="3.5" r="1.6" />
      <circle cx="13" cy="4" r="1.6" />
      <circle cx="4" cy="13" r="1.6" />
      <path d="M4.4 4.6 6.4 6.6M11.7 5 9.6 6.6M5.2 11.9 6.8 9.7" />
    </svg>
  )
}

function ThemeIcon({ theme }: { theme: 'light' | 'dark' }): React.JSX.Element {
  if (theme === 'dark') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
      </svg>
    )
  }
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M13.4 9.6A5.8 5.8 0 0 1 6.4 2.6a5.8 5.8 0 1 0 7 7Z" />
    </svg>
  )
}

interface Props {
  info: VaultInfo | null
  onOpenVault: () => void
  onOpenQuickOpen: () => void
}

export function TopBar({ info, onOpenVault, onOpenQuickOpen }: Props): React.JSX.Element {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const drawerTab = useUiStore((s) => s.drawerTab)
  const toggleDrawer = useUiStore((s) => s.toggleDrawer)
  const theme = useUiStore((s) => s.theme)
  const toggleTheme = useUiStore((s) => s.toggleTheme)
  const mainView = useUiStore((s) => s.mainView)
  const setMainView = useUiStore((s) => s.setMainView)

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
      <span className="vault-path" title={info?.root ?? ''}>
        {info ? info.root : '未打开文件夹'}
      </span>
      <span className="spacer" />
      {info && (
        <>
          <button className="quick-open-btn" onClick={onOpenQuickOpen} title="快速打开（Ctrl+K）">
            <SearchIcon />
            <span>快速打开</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className={`icon-btn ${mainView === 'graph' ? 'active' : ''}`}
            title="全库知识图谱"
            aria-label="全库知识图谱"
            onClick={() => setMainView(mainView === 'graph' ? 'editor' : 'graph')}
          >
            <GraphIcon />
          </button>
          <span className="topbar-sep" />
          <div className="drawer-switch">
            <button
              className={drawerTab === 'backlinks' ? 'active' : ''}
              onClick={() => toggleDrawer('backlinks')}
            >
              反链
            </button>
            <button
              className={drawerTab === 'links' ? 'active' : ''}
              onClick={() => toggleDrawer('links')}
            >
              链接
            </button>
            <button
              className={drawerTab === 'ai' ? 'active' : ''}
              onClick={() => toggleDrawer('ai')}
            >
              学习
            </button>
            <button
              className={drawerTab === 'graph' ? 'active' : ''}
              onClick={() => toggleDrawer('graph')}
            >
              图谱
            </button>
          </div>
          <span className="topbar-sep" />
        </>
      )}
      <button
        className="icon-btn"
        title={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'}
        aria-label={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'}
        onClick={toggleTheme}
      >
        <ThemeIcon theme={theme} />
      </button>
      <button onClick={onOpenVault}>打开文件夹</button>
    </header>
  )
}
