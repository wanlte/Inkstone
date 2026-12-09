import { useEffect, useRef, useState } from 'react'
import type { Backlink, TitleEntry } from '@shared/types'
import { findUnlinkedMentions, type MentionSuggestion } from '@shared/link-mentions'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { useLinkStore } from '../../stores/linkStore'
import { useUiStore } from '../../stores/uiStore'

const MAX_VISIBLE_MENTIONS = 6

export function BacklinksPanel(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const indexRev = useDocStore((s) => s.indexRev)
  const setDrawerTab = useUiStore((s) => s.setDrawerTab)
  const [items, setItems] = useState<Backlink[]>([])
  const [mentions, setMentions] = useState<MentionSuggestion[]>([])
  const titlesRef = useRef<TitleEntry[]>([])

  useEffect(() => {
    if (!path) {
      setItems([])
      setMentions([])
      return
    }
    let cancelled = false
    Promise.all([api.links.backlinks(path), api.links.titles()])
      .then(([backlinks, titles]) => {
        if (cancelled) return
        titlesRef.current = titles
        setItems(backlinks)
        setMentions(findUnlinkedMentions(useDocStore.getState().content, titles, path))
      })
      .catch(() => {
        if (!cancelled) {
          setItems([])
          setMentions([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [path, indexRev])

  if (!path) {
    return <div className="backlinks-panel"><div className="panel-empty">打开一篇笔记后显示反向链接</div></div>
  }

  const insertMention = (suggestion: MentionSuggestion): void => {
    useLinkStore.getState().insertMention(suggestion)
    const content = useDocStore.getState().content
    setMentions(findUnlinkedMentions(content, titlesRef.current, path))
  }

  return (
    <div className="backlinks-panel">
      <div className="panel-title">反向链接{items.length > 0 ? ` (${items.length})` : ''}</div>
      {items.length === 0 ? (
        <div className="panel-empty">还没有笔记链接到这里</div>
      ) : (
        items.map((item, index) => (
          <div
            key={`${item.sourcePath}:${item.line}:${index}`}
            className="backlink-item"
            title={item.raw}
            onClick={() => void useDocStore.getState().openFile(item.sourcePath, item.line)}
          >
            <div className="backlink-source">
              {item.sourceTitle}
              <span className="backlink-line">第 {item.line} 行</span>
            </div>
            <div className="backlink-context">{item.context}</div>
          </div>
        ))
      )}
      <div className="backlink-sep" />
      <div className="panel-title">
        未链接提及{mentions.length > 0 ? ` (${mentions.length})` : ''}
      </div>
      {mentions.length === 0 ? (
        <div className="panel-empty">正文里没有提到其他笔记的标题。</div>
      ) : (
        <>
          {mentions.slice(0, MAX_VISIBLE_MENTIONS).map((item) => (
            <div className="link-item" key={`${item.path}\u0000${item.index}`}>
              <div className="link-item-main">
                <div className="link-item-title">《{item.title}》</div>
                <div className="link-item-snippet">{item.snippet}</div>
              </div>
              <button onClick={() => insertMention(item)}>转链接</button>
            </div>
          ))}
          {mentions.length > MAX_VISIBLE_MENTIONS && (
            <button className="backlinks-more" onClick={() => setDrawerTab('links')}>
              还有 {mentions.length - MAX_VISIBLE_MENTIONS} 处，去链接面板查看
            </button>
          )}
        </>
      )}
    </div>
  )
}
