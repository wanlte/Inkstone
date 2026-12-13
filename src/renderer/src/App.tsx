import { useEffect, useRef, useState } from 'react'
import { isReadOnlyDoc } from '@shared/file-kind'
import { EditorPane } from './components/editor/EditorPane'
import { HtmlFilePane } from './components/editor/HtmlFilePane'
import { DocumentViewer } from './components/documents/DocumentViewer'
import { PptGenerator } from './components/documents/PptGenerator'
import { FileTree } from './components/file-tree/FileTree'
import { TopBar } from './components/layout/TopBar'
import { TabBar } from './components/layout/TabBar'
import { StatusBar } from './components/layout/StatusBar'
import { TaskCenter } from './components/tasks/TaskCenter'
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
import { SettingsDialog } from './components/settings/SettingsDialog'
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
import { useUiStore, clampChatSplitRatio } from './stores/uiStore'
import { useVaultStore } from './stores/vaultStore'

type SideTab = 'files' | 'search'

interface CreateRequest {
  kind: 'new-note' | 'new-dir'
  token: number
}

export default function App(): React.JSX.Element {
  const info = useVaultStore((s) => s.info)
  const tree = useVaultStore((s) => s.tree)
  const recent = useVaultStore((s) => s.recent)
  const loading = useVaultStore((s) => s.loading)
  const status = useDocStore((s) => s.status)
  const lastError = useDocStore((s) => s.lastError)
  const activeKind = useDocStore((s) => s.activeKind)
  const activeIsDoc = isReadOnlyDoc(activeKind)
  const activeIsHtml = activeKind === 'html'
  const viewMode = useUiStore((s) => s.viewMode)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const mainView = useUiStore((s) => s.mainView)
  const chatSplit = useUiStore((s) => s.chatSplit)
  const chatSplitRatio = useUiStore((s) => s.chatSplitRatio)
  const splitRef = useRef<HTMLDivElement>(null)
  const [dragRatio, setDragRatio] = useState<number | null>(null)
  const [sideTab, setSideTab] = useState<SideTab>('files')
  const [quickOpen, setQuickOpen] = useState(false)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [pptGenOpen, setPptGenOpen] = useState(false)
  const [newVaultOpen, setNewVaultOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const settingsOpen = useUiStore((s) => s.settingsOpen)
  const closeSettings = useUiStore((s) => s.closeSettings)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [createRequest, setCreateRequest] = useState<CreateRequest | null>(null)
  const createMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!createMenuOpen) return
    const onMouseDown = (event: MouseEvent): void => {
      if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
        setCreateMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [createMenuOpen])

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

  const handleDividerMouseDown = (event: React.MouseEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const container = splitRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratioFromX = (x: number): number => clampChatSplitRatio((rect.right - x) / rect.width)
    document.body.classList.add('chat-split-resizing')
    const onMove = (moveEvent: MouseEvent): void => {
      setDragRatio(ratioFromX(moveEvent.clientX))
    }
    const onUp = (upEvent: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.classList.remove('chat-split-resizing')
      useUiStore.getState().setChatSplitRatio(ratioFromX(upEvent.clientX))
      setDragRatio(null)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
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
        onOpenSettings={() => useUiStore.getState().openSettings()}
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
              <p className="muted">选择一个本地文件夹作为知识库，支持 .md 笔记与 .html 页面。</p>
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
              </div>
              <div className="side-create" ref={createMenuRef}>
                <button className="side-create-btn" onClick={() => setCreateMenuOpen((open) => !open)}>
                  <span className="side-create-plus">＋</span>
                  <span>新建</span>
                  <span className="side-create-caret">▾</span>
                </button>
                {createMenuOpen && (
                  <div className="side-create-menu" role="menu">
                    <button
                      role="menuitem"
                      onClick={() => {
                        setCreateMenuOpen(false)
                        setCreateRequest({ kind: 'new-note', token: Date.now() })
                      }}
                    >
                      新建笔记
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setCreateMenuOpen(false)
                        setCreateRequest({ kind: 'new-dir', token: Date.now() })
                      }}
                    >
                      新建文件夹
                    </button>
                    <div className="side-create-sep" />
                    <button
                      role="menuitem"
                      onClick={() => {
                        setCreateMenuOpen(false)
                        setCaptureOpen(true)
                      }}
                    >
                      快速摘录
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setCreateMenuOpen(false)
                        setImportOpen(true)
                      }}
                    >
                      导入本地文件…
                    </button>
                    <div className="side-create-sep" />
                    <button
                      role="menuitem"
                      onClick={() => {
                        setCreateMenuOpen(false)
                        setPptGenOpen(true)
                      }}
                    >
                      AI 生成 PPT…
                    </button>
                  </div>
                )}
              </div>
              {sideTab === 'files' ? (
                <FileTree nodes={tree} createRequest={createRequest} />
              ) : (
                <SearchPanel />
              )}
            </aside>
          )}
          <div className="editor-column">
            {mainView === 'graph' ? (
              <GraphView />
            ) : mainView === 'chat' ? (
              <ChatPage />
            ) : chatSplit ? (
              <div className="editor-split" ref={splitRef}>
                <div className="panes editor-split-main">
                  {activeIsDoc ? (
                    <DocumentViewer kind={activeKind} />
                  ) : activeIsHtml ? (
                    <HtmlFilePane />
                  ) : (
                    <EditorPane />
                  )}
                  {!activeIsDoc && !activeIsHtml && viewMode === 'split' && (
                    <section className="preview-pane">
                      <PreviewPane />
                    </section>
                  )}
                </div>
                <div
                  className={`chat-split-divider${dragRatio !== null ? ' dragging' : ''}`}
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="调整对话面板宽度"
                  title="拖动调整对话面板宽度"
                  onMouseDown={handleDividerMouseDown}
                />
                <section
                  className="chat-split-pane"
                  style={{ flexBasis: `${(dragRatio ?? chatSplitRatio) * 100}%` }}
                >
                  <ChatPage />
                </section>
              </div>
            ) : (
              <div className="panes">
                {activeIsDoc ? (
                  <DocumentViewer kind={activeKind} />
                ) : activeIsHtml ? (
                  <HtmlFilePane />
                ) : (
                  <EditorPane />
                )}
                {!activeIsDoc && !activeIsHtml && viewMode === 'split' && (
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
      {info && <TaskCenter />}
      {settingsOpen && <SettingsDialog onClose={closeSettings} />}
      {quickOpen && <QuickSwitcher onClose={() => setQuickOpen(false)} />}
      {captureOpen && info && <CaptureDialog onClose={() => setCaptureOpen(false)} />}
      {importOpen && info && <ImportPreviewDialog onClose={() => setImportOpen(false)} />}
      {pptGenOpen && info && <PptGenerator onClose={() => setPptGenOpen(false)} />}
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
