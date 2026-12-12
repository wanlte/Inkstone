import { useEffect, useRef, useState } from 'react'
import { isReadOnlyDoc } from '@shared/file-kind'
import { useDocStore } from '../../stores/docStore'
import { useUiStore, type ViewMode } from '../../stores/uiStore'

function tabTitle(path: string): string {
  const name = path.split('/').pop() ?? path
  return name.replace(/\.md$/i, '')
}

const MODES: { value: ViewMode; label: string }[] = [
  { value: 'write', label: '写作' },
  { value: 'split', label: '分屏' },
  { value: 'source', label: '源码' }
]

export function TabBar(): React.JSX.Element | null {
  const tabs = useDocStore((s) => s.tabs)
  const active = useDocStore((s) => s.path)
  const activeKind = useDocStore((s) => s.activeKind)
  const viewMode = useUiStore((s) => s.viewMode)
  const setViewMode = useUiStore((s) => s.setViewMode)
  const [modeOpen, setModeOpen] = useState(false)
  const modeRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!modeOpen) return
    const onMouseDown = (event: MouseEvent): void => {
      if (modeRef.current && !modeRef.current.contains(event.target as Node)) setModeOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setModeOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [modeOpen])

  if (tabs.length === 0) return null

  const currentMode = MODES.find((mode) => mode.value === viewMode) ?? MODES[0]

  return (
    <div className="tabbar">
      <div className="tab-list">
        {tabs.map((tab) => {
          const dot = tab.dirty || tab.status === 'conflict' || tab.status === 'deleted'
          return (
            <div
              key={tab.path}
              className={`tab ${tab.path === active ? 'active' : ''}`}
              title={tab.path}
              onMouseDown={(event) => {
                if (event.button === 0) void useDocStore.getState().switchTab(tab.path)
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault()
                  void useDocStore.getState().closeTab(tab.path)
                }
              }}
            >
              <span className="tab-title">{tabTitle(tab.path)}</span>
              {dot && (
                <span
                  className={`tab-dot ${tab.status === 'conflict' || tab.status === 'deleted' ? 'conflict' : ''}`}
                />
              )}
              <button
                className="tab-close"
                title="关闭标签"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation()
                  void useDocStore.getState().closeTab(tab.path)
                }}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>
      {!isReadOnlyDoc(activeKind) && (
      <div className="mode-menu" ref={modeRef}>
        <button
          className={`mode-menu-btn ${modeOpen ? 'active' : ''}`}
          title="切换视图模式"
          onClick={() => setModeOpen((open) => !open)}
        >
          {currentMode.label}
          <span className="mode-caret">▾</span>
        </button>
        {modeOpen && (
          <div className="mode-menu-list" role="menu">
            {MODES.map((mode) => (
              <button
                key={mode.value}
                role="menuitemradio"
                aria-checked={viewMode === mode.value}
                className={viewMode === mode.value ? 'active' : ''}
                onClick={() => {
                  setViewMode(mode.value)
                  setModeOpen(false)
                }}
              >
                {mode.label}
              </button>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  )
}
