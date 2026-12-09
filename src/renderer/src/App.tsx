import { useEffect, useState } from 'react'
import { EditorPane } from './components/editor/EditorPane'
import { FileTree } from './components/file-tree/FileTree'
import { TopBar } from './components/layout/TopBar'
import { TabBar } from './components/layout/TabBar'
import { StatusBar } from './components/layout/StatusBar'
import { RightDrawer } from './components/layout/RightDrawer'
import { GraphView } from './components/graph/GraphView'
import { ChatPage } from './components/chat/ChatPage'
import { PreviewPane } from './components/preview/PreviewPane'
import { QuickSwitcher } from './components/quick-open/QuickSwitcher'
import { CaptureDialog } from './components/capture/CaptureDialog'
import { ImportPreviewDialog } from './components/import/ImportPreviewDialog'
import {
  NewVaultDialog,
  VaultInfoDialog,
  VaultPickerDialog
} from './components/vault/VaultDialogs'
import { SearchPanel } from './components/search/SearchPanel'
import { refreshTitles } from './lib/titles'
import {
  cancelVaultSwitch,
  prepareVaultSwitch,
  restoreVaultSession,
  startVaultSessionSync,
  switchVault
} from './lib/vault-session'
import { useAiStore } from './stores/aiStore'
import { useChatPageStore } from './stores/chatPageStore'
import { useDocStore } from './stores/docStore'
import { usePluginStore } from './stores/pluginStore'
import { useUiStore } from './stores/uiStore'
import { useVaultStore } from './stores/vaultStore'

type SideTab = 'files' | 'search'

export default function App(): React.JSX.Element {
  const info = useVaultStore((s) => s.info)
  const tree = useVaultStore((s) => s.tree)
  const recent = useVaultStore((s) => s.recent)
  const loading = useVaultStore((s) => s.loading)
  const status = useDocStore((s) => s.status)
  const lastError = useDocStore((s) => s.lastError)
  const viewMode = useUiStore((s) => s.viewMode)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const mainView = useUiStore((s) => s.mainView)
  const [sideTab, setSideTab] = useState<SideTab>('files')
  const [quickOpen, setQuickOpen] = useState(false)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [newVaultOpen, setNewVaultOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    startVaultSessionSync()
    void useVaultStore
      .getState()
      .init()
      .then(async () => {
        const current = useVaultStore.getState().info
        if (current) await restoreVaultSession(current.root)
        else setPickerOpen(true)
        void refreshTitles()
      })
    const offTree = window.api.events.onTreeChanged(() => {
      void useVaultStore.getState().refreshTree()
      void refreshTitles()
    })
    const offFile = window.api.events.onFileChanged((event) => {
      void useDocStore.getState().handleExternalChange(event.rel)
    })
    const offIndex = window.api.events.onIndexUpdated(() => {
      useDocStore.setState((state) => ({ indexRev: state.indexRev + 1 }))
    })
    const offAiChunk = window.api.ai.events.onChunk((event) => {
      useAiStore.getState().handleChunk(event)
      useChatPageStore.getState().handleChunk(event)
    })
    const offAiDone = window.api.ai.events.onDone((event) => {
      useAiStore.getState().handleDone(event)
      useChatPageStore.getState().handleDone(event)
    })
    const offAiError = window.api.ai.events.onError((event) => {
      useAiStore.getState().handleError(event)
      useChatPageStore.getState().handleError(event)
    })
    const offPlugins = window.api.events.onPluginsChanged(() => {
      void usePluginStore.getState().load()
    })
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (document.querySelector('.quick-open-mask')) return
        if (useUiStore.getState().drawerTab) return
        const view = useUiStore.getState().mainView
        if (view === 'graph' || view === 'chat') {
          event.preventDefault()
          useUiStore.getState().setMainView('editor')
        }
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void useDocStore.getState().save()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (useVaultStore.getState().info) setQuickOpen(true)
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        if (document.querySelector('.quick-open-mask')) return
        const active = useDocStore.getState().path
        if (active) void useDocStore.getState().closeTab(active)
        return
      }
      if (event.ctrlKey && event.key === 'Tab') {
        event.preventDefault()
        if (document.querySelector('.quick-open-mask')) return
        const { tabs, path } = useDocStore.getState()
        if (tabs.length < 2 || !path) return
        const index = tabs.findIndex((tab) => tab.path === path)
        if (index < 0) return
        const delta = event.shiftKey ? -1 : 1
        const next = tabs[(index + delta + tabs.length) % tabs.length]
        if (next) void useDocStore.getState().switchTab(next.path)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      offTree()
      offFile()
      offIndex()
      offAiChunk()
      offAiDone()
      offAiError()
      offPlugins()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const handleOpenVault = async (): Promise<void> => {
    if (!(await prepareVaultSwitch())) return
    const result = await useVaultStore.getState().openDialog()
    if (!result) {
      cancelVaultSwitch()
      return
    }
    await switchVault(result)
  }

  const handleOpenRecent = async (root: string): Promise<void> => {
    if (root === useVaultStore.getState().info?.root) return
    if (!(await prepareVaultSwitch())) return
    const result = await useVaultStore.getState().openPath(root)
    if (!result) {
      cancelVaultSwitch()
      useDocStore.setState({ lastError: '无法打开该知识库文件夹' })
      return
    }
    await switchVault(result)
  }

  const handleCreateVault = async (root: string): Promise<void> => {
    setNewVaultOpen(false)
    setPickerOpen(false)
    const current = useVaultStore.getState().info
    if (current?.root === root) return
    if (current && !(await prepareVaultSwitch())) return
    const result = await useVaultStore.getState().openPath(root)
    if (!result) {
      if (current) cancelVaultSwitch()
      useDocStore.setState({ lastError: '知识库已创建，但打开失败，请从下拉菜单手动切换' })
      return
    }
    await switchVault(result)
  }

  const handleWorkspaceMouseDown = (event: React.MouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    if (target.closest('.right-drawer') || target.closest('.topbar')) return
    if (useUiStore.getState().drawerTab) useUiStore.getState().setDrawerTab(null)
  }

  return (
    <div className="app">
      <TopBar
        info={info}
        recent={recent}
        onOpenVault={() => void handleOpenVault()}
        onOpenRecent={(root) => void handleOpenRecent(root)}
        onOpenQuickOpen={() => setQuickOpen(true)}
        onNewVault={() => setNewVaultOpen(true)}
        onEditInfo={() => setInfoOpen(true)}
      />
      <TabBar />
      {status === 'conflict' && (
        <div className="banner">
          <span>磁盘上的文件已被外部修改。</span>
          <button onClick={() => void useDocStore.getState().reloadFromDisk()}>重新加载</button>
          <button onClick={() => void useDocStore.getState().overwriteWithLocal()}>
            保留本地并覆盖
          </button>
        </div>
      )}
      {status === 'deleted' && (
        <div className="banner">
          <span>文件已从磁盘删除。继续编辑并保存将重新创建该文件。</span>
          <button
            onClick={() => {
              const active = useDocStore.getState().path
              if (active) void useDocStore.getState().closeTab(active)
            }}
          >
            关闭标签
          </button>
        </div>
      )}
      {lastError && (
        <div className="banner error">
          <span>{lastError}</span>
          <button onClick={() => useDocStore.setState({ lastError: null })}>知道了</button>
        </div>
      )}
      {!info ? (
        <div className="welcome">
          {loading ? (
            <p className="muted">正在加载…</p>
          ) : (
            <>
              <h1>本地知识库</h1>
              <p className="muted">选择一个本地文件夹作为知识库，所有内容都是 .md 文件。</p>
              <div className="welcome-actions">
                <button onClick={() => void handleOpenVault()} disabled={loading}>
                  打开文件夹
                </button>
                <button onClick={() => setNewVaultOpen(true)} disabled={loading}>
                  新建知识库
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="workspace" onMouseDown={handleWorkspaceMouseDown}>
          {sidebarOpen && (
            <aside className="sidebar">
              <div className="side-tabs">
                <button
                  className={sideTab === 'files' ? 'active' : ''}
                  onClick={() => setSideTab('files')}
                >
                  文件
                </button>
                <button
                  className={sideTab === 'search' ? 'active' : ''}
                  onClick={() => setSideTab('search')}
                >
                  搜索
                </button>
                <button className="side-capture" onClick={() => setCaptureOpen(true)}>
                  摘录
                </button>
                <button className="side-capture" onClick={() => setImportOpen(true)}>
                  导入
                </button>
              </div>
              {sideTab === 'files' ? <FileTree nodes={tree} /> : <SearchPanel />}
            </aside>
          )}
          <div className="editor-column">
            {mainView === 'graph' ? (
              <GraphView />
            ) : mainView === 'chat' ? (
              <ChatPage />
            ) : (
              <div className="panes">
                <EditorPane />
                {viewMode === 'split' && (
                  <section className="preview-pane">
                    <PreviewPane />
                  </section>
                )}
              </div>
            )}
          </div>
          <RightDrawer />
        </div>
      )}
      {info && <StatusBar />}
      {quickOpen && <QuickSwitcher onClose={() => setQuickOpen(false)} />}
      {captureOpen && info && <CaptureDialog onClose={() => setCaptureOpen(false)} />}
      {importOpen && info && <ImportPreviewDialog onClose={() => setImportOpen(false)} />}
      {newVaultOpen && (
        <NewVaultDialog
          onClose={() => setNewVaultOpen(false)}
          onCreated={(root) => void handleCreateVault(root)}
        />
      )}
      {infoOpen && info && <VaultInfoDialog info={info} onClose={() => setInfoOpen(false)} />}
      {pickerOpen && (
        <VaultPickerDialog
          recent={recent}
          onPick={(root) => {
            setPickerOpen(false)
            void handleOpenRecent(root)
          }}
          onOpenFolder={() => {
            setPickerOpen(false)
            void handleOpenVault()
          }}
          onNew={() => {
            setPickerOpen(false)
            setNewVaultOpen(true)
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  )
}
