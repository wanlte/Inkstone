import { useEffect } from 'react'
import { AiPanel } from '../ai/AiPanel'
import { BacklinksPanel } from '../backlinks/BacklinksPanel'
import { GraphPanel } from '../graph/GraphPanel'
import { LinkSuggestPanel } from '../links/LinkSuggestPanel'
import { useDocStore } from '../../stores/docStore'
import { useUiStore, type DrawerTab } from '../../stores/uiStore'

const TITLES: Record<DrawerTab, string> = {
  backlinks: '反向链接',
  links: '链接建议',
  ai: '学习教练',
  graph: '关系图谱'
}

export function RightDrawer(): React.JSX.Element | null {
  const tab = useUiStore((s) => s.drawerTab)
  const setDrawerTab = useUiStore((s) => s.setDrawerTab)
  const hasDoc = useDocStore((s) => s.path !== null)

  useEffect(() => {
    if (!tab) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDrawerTab(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [tab, setDrawerTab])

  if (!tab) return null

  return (
    <aside className="right-drawer" aria-label={TITLES[tab]}>
      <div className="right-drawer-head">
        <span className="right-drawer-title">{TITLES[tab]}</span>
        <button className="icon-btn" title="关闭（Esc）" aria-label="关闭" onClick={() => setDrawerTab(null)}>
          ×
        </button>
      </div>
      <div className={`right-drawer-body drawer-body-${tab}`}>
        {tab === 'backlinks' && (
          <div className="drawer-scroll">
            {hasDoc ? (
              <BacklinksPanel />
            ) : (
              <div className="panel-empty">打开一篇笔记后显示反向链接。</div>
            )}
          </div>
        )}
        {tab === 'ai' && <AiPanel />}
        {tab === 'links' && (
          <div className="drawer-scroll">
            <LinkSuggestPanel />
          </div>
        )}
        {tab === 'graph' && <GraphPanel />}
      </div>
    </aside>
  )
}
