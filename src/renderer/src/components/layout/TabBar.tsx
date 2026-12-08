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
  const viewMode = useUiStore((s) => s.viewMode)
  const setViewMode = useUiStore((s) => s.setViewMode)

  if (tabs.length === 0) return null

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
      <div className="mode-switch">
        {MODES.map((mode) => (
          <button
            key={mode.value}
            className={viewMode === mode.value ? 'active' : ''}
            onClick={() => setViewMode(mode.value)}
          >
            {mode.label}
          </button>
        ))}
      </div>
    </div>
  )
}
