import { useEffect } from 'react'
import { AiPanel } from '../ai/AiPanel'
import { BacklinksPanel } from '../backlinks/BacklinksPanel'
import { GraphPanel } from '../graph/GraphPanel'
import { LinkSuggestPanel } from '../links/LinkSuggestPanel'
import { TocPanel } from '../toc/TocPanel'
import { useDocStore } from '../../stores/docStore'
import { DRAWER_TITLES, useUiStore } from '../../stores/uiStore'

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
    <aside className="right-drawer" aria-label={DRAWER_TITLES[tab]}>
      <div className="right-drawer-head">
        <span className="right-drawer-title">{DRAWER_TITLES[tab]}</span>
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
        {tab === 'toc' && (
          <div className="drawer-scroll">
            {hasDoc ? (
              <TocPanel />
            ) : (
              <div className="panel-empty">打开一篇文档后显示目录。</div>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
