import { useEffect, useMemo, useRef, useState } from 'react'
import MarkdownIt from 'markdown-it'
import type { ChatScope } from '../../stores/chatPageStore'
import { baseTitle, dirOf, useChatPageStore } from '../../stores/chatPageStore'
import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'
import { usePluginStore } from '../../stores/pluginStore'
import { useUiStore } from '../../stores/uiStore'
import { useVaultStore } from '../../stores/vaultStore'
import { totalsText } from '../../lib/usage-format'
import { useDragHeight } from '../../lib/use-drag-height'
import { UsageLine } from '../ai/UsageLine'
import { AiFileOpsCard } from './AiFileOpsCard'
import { HtmlPreviewCard } from './HtmlPreviewCard'
import { PluginCreatorDialog } from './PluginCreatorDialog'
import { PluginDrawer } from './PluginDrawer'
import { ReuseDialog } from '../reuse/ReuseDialog'

const md = new MarkdownIt({ html: false, linkify: false, breaks: true })

/** 提取回复中的 ```html 围栏代码块，供沙箱预览 */
function extractHtmlBlocks(content: string): string[] {
  const blocks: string[] = []
  const pattern = /```html[ \t]*\r?\n([\s\S]*?)\r?\n```/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content)) !== null) {
    const code = match[1]?.trim() ?? ''
    if (code) blocks.push(code)
  }
  return blocks
}

const SCOPES: { value: ChatScope; label: string }[] = [
  { value: 'note', label: '笔记' },
  { value: 'folder', label: '文件夹' },
  { value: 'vault', label: '全库' }
]

const EXAMPLES: Record<ChatScope, string[]> = {
  note: [
    '这篇笔记的核心结论是什么？',
    '文中哪些概念还没有解释清楚？',
    '用三个问题检验我是否理解了这篇笔记'
  ],
  folder: [
    '这个文件夹里的内容可以分成哪几个主题？',
    '哪些笔记之间应该建立链接？为什么？',
    '给我一条从基础到进阶的学习顺序'
  ],
  vault: [
    '总结整个知识库的结构和主题分布',
    '找出内容重复或可能矛盾的笔记',
    '关于某个概念，全库里有哪些相关记录？'
  ]
}

const SCOPE_LABEL: Record<ChatScope, string> = {
  note: '笔记',
  folder: '文件夹',
  vault: '全库'
}

function sessionTimeText(at: number): string {
  const diff = Date.now() - at
  const minute = 60_000
  if (diff < minute) return '刚刚'
  if (diff < 60 * minute) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < 24 * 60 * minute) return `${Math.floor(diff / (60 * minute))} 小时前`
  const date = new Date(at)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function ChatPage(): React.JSX.Element {
  const scope = useChatPageStore((s) => s.scope)
  const messages = useChatPageStore((s) => s.messages)
  const streamingText = useChatPageStore((s) => s.streamingText)
  const streaming = useChatPageStore((s) => s.streaming)
  const planning = useChatPageStore((s) => s.planning)
  const allowFileOps = useChatPageStore((s) => s.allowFileOps)
  const error = useChatPageStore((s) => s.error)
  const usage = useChatPageStore((s) => s.usage)
  const activePath = useDocStore((s) => s.path)
  const scopeDir = useAiStore((s) => s.scopeDir)
  const hasKey = useAiStore((s) => s.status?.hasKey ?? null)
  const plugins = usePluginStore((s) => s.plugins)
  const activeSlug = usePluginStore((s) => s.activeSlug)
  const mainView = useUiStore((s) => s.mainView)
  const chatSplit = useUiStore((s) => s.chatSplit)
  const inSplit = mainView === 'editor' && chatSplit
  const sessions = useChatPageStore((s) => s.sessions)
  const activeId = useChatPageStore((s) => s.activeId)
  const vaultRoot = useChatPageStore((s) => s.vaultRoot)
  const currentRoot = useVaultStore((s) => s.info?.root) ?? null
  const [text, setText] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [sessionsOpen, setSessionsOpen] = useState(false)
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [reusePaths, setReusePaths] = useState<string[] | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const composer = useDragHeight({
    storageKey: 'lkb-chat-composer-h',
    min: 56,
    max: 280,
    initial: 82
  })

  useEffect(() => {
    void useChatPageStore.getState().loadUsage()
    void useAiStore.getState().init()
    void usePluginStore.getState().load()
    if (currentRoot && vaultRoot !== currentRoot) {
      void useChatPageStore.getState().initSessions(currentRoot)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRoot])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streamingText])

  useEffect(() => {
    if (!menuOpen) return
    const close = (): void => setMenuOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpen])

  const folderDir = activePath ? dirOf(activePath) : scopeDir
  const scopeHint =
    scope === 'note'
      ? activePath
        ? activePath
        : '当前没有打开笔记'
      : scope === 'folder'
        ? folderDir || '知识库根目录'
        : '全部笔记'

  const htmlCache = useMemo(
    () => messages.map((message) => (message.role === 'assistant' ? md.render(message.content) : '')),
    [messages]
  )

  const htmlBlocksCache = useMemo(
    () =>
      messages.map((message) =>
        message.role === 'assistant' ? extractHtmlBlocks(message.content) : []
      ),
    [messages]
  )

  const promptChips = plugins.filter((plugin) => plugin.kind === 'prompt' && plugin.enabled)

  const triggerHint = useMemo(() => {
    const match = text.trimStart().match(/^[/／]([^/\s／]+)(?:\s|$)/)
    if (!match) return null
    const token = match[1].toLowerCase()
    const hit = plugins.find(
      (plugin) =>
        plugin.kind === 'prompt' &&
        plugin.enabled &&
        plugin.valid &&
        plugin.triggers.some((trigger) => trigger.trim().toLowerCase() === token)
    )
    return hit
      ? `将通过插件「${hit.name}」回答`
      : `没有匹配 /${match[1]} 的插件，将按默认问答处理`
  }, [text, plugins])

  const send = async (): Promise<void> => {
    const value = text.trim()
    if (!value) return
    setText('')
    await useChatPageStore.getState().send(value)
  }

  const fillExample = (example: string): void => {
    setText(example)
    inputRef.current?.focus()
  }

  const toggleLayout = (): void => {
    if (inSplit) {
      useUiStore.getState().setChatSplit(false)
      useUiStore.getState().setMainView('chat')
    } else {
      useUiStore.getState().setMainView('editor')
      useUiStore.getState().setChatSplit(true)
    }
  }

  return (
    <div className="chat-page">
      <div className="chat-page-head">
        <div className="chat-page-title-row">
          <div className="chat-scope-switch">
            {SCOPES.map((item) => (
              <button
                key={item.value}
                className={scope === item.value ? 'active' : ''}
                title={item.value === 'note' ? '围绕当前打开的笔记提问' : undefined}
                disabled={item.value === 'note' && !activePath && scope !== 'note'}
                onClick={() => useChatPageStore.getState().setScope(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="chat-scope-hint" title={scopeHint}>
            {scopeHint}
          </span>
          <span className="spacer" />
          <button
            className="chat-head-btn"
            title="开始新对话，当前对话会保留在历史会话里"
            onClick={() => {
              useChatPageStore.getState().newSession()
              setSessionsOpen(false)
            }}
          >
            ＋ 新对话
          </button>
          <button
            className={`chat-head-btn${sessionsOpen ? ' active' : ''}`}
            title="查看历史会话，可切换或删除"
            onClick={() => setSessionsOpen((open) => !open)}
          >
            会话{sessions.length > 0 ? ` ${sessions.length}` : ''}
          </button>
          <div className="chat-head-more">
            <button
              className="chat-head-btn"
              title="更多"
              onClick={(event) => {
                event.stopPropagation()
                setMenuOpen((open) => !open)
              }}
            >
              ⋯
            </button>
            {menuOpen && (
              <div className="chat-head-menu" onClick={(event) => event.stopPropagation()}>
                <button
                  onClick={() => {
                    setMenuOpen(false)
                    toggleLayout()
                  }}
                >
                  {inSplit ? '切换为全屏对话' : '切换为并排对话'}
                </button>
                {messages.length > 0 && (
                  <button
                    disabled={streaming}
                    onClick={() => {
                      setMenuOpen(false)
                      useChatPageStore.getState().clear()
                    }}
                  >
                    清空当前对话
                  </button>
                )}
                {usage && (
                  <div className="chat-head-menu-info">
                    <span>今日 {totalsText(usage.today)}</span>
                    <span>本月 {totalsText(usage.month)}</span>
                    <span className={usage.peakNow ? 'peak' : ''}>
                      {usage.peakNow ? '高峰计价' : '低谷计价'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {sessionsOpen && (
        <div className="chat-session-panel">
          <div className="chat-session-panel-head">
            <span>历史会话</span>
            <span className="spacer" />
            <button className="chat-session-close" onClick={() => setSessionsOpen(false)}>
              收起
            </button>
          </div>
          {sessions.length === 0 ? (
            <div className="chat-session-empty">还没有历史会话，发送消息后会自动保存。</div>
          ) : (
            <div className="chat-session-list">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className={`chat-session-item${session.id === activeId ? ' active' : ''}`}
                  onClick={() => {
                    useChatPageStore.getState().switchSession(session.id)
                    setSessionsOpen(false)
                  }}
                >
                  <div className="chat-session-item-main">
                    <div className="chat-session-item-title" title={session.title}>
                      {session.title}
                    </div>
                    <div className="chat-session-item-meta">
                      {SCOPE_LABEL[session.scope]} · {session.messages.length} 条 ·{' '}
                      {sessionTimeText(session.updatedAt)}
                      {session.id === activeId ? ' · 当前' : ''}
                    </div>
                  </div>
                  <button
                    className="chat-session-delete"
                    title="删除这个会话"
                    onClick={(event) => {
                      event.stopPropagation()
                      if (window.confirm(`删除会话「${session.title}」？对话记录将被移除，不可恢复。`)) {
                        useChatPageStore.getState().deleteSession(session.id)
                      }
                    }}
                  >
                    删除
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="chat-plugin-bar">
        <button
          className={`chat-plugin-chip${activeSlug === null ? ' active' : ''}`}
          onClick={() => usePluginStore.getState().setActive(null)}
        >
          默认问答
        </button>
        {promptChips.map((plugin) => (
          <button
            key={plugin.slug}
            className={`chat-plugin-chip${activeSlug === plugin.slug ? ' active' : ''}${
              plugin.valid ? '' : ' invalid'
            }`}
            disabled={!plugin.valid}
            title={
              plugin.valid
                ? `触发词：${plugin.triggers.join('、')}`
                : `插件无效：${plugin.errors.join('；')}`
            }
            onClick={() =>
              usePluginStore
                .getState()
                .setActive(activeSlug === plugin.slug ? null : plugin.slug)
            }
          >
            {plugin.name}
          </button>
        ))}
        <span className="spacer" />
        <button className="chat-plugin-manage" onClick={() => setDrawerOpen((open) => !open)}>
          插件
        </button>
      </div>

      {drawerOpen && (
        <PluginDrawer onClose={() => setDrawerOpen(false)} onCreate={() => setCreatorOpen(true)} />
      )}

      <div className="chat-page-messages" ref={listRef}>
        {messages.length === 0 && !streaming && (
          <div className="chat-page-empty">
            <div className="chat-page-empty-title">
              {scope === 'note'
                ? activePath
                  ? `围绕《${baseTitle(activePath)}》提问`
                  : '先打开一篇笔记，再开始提问'
                : scope === 'folder'
                  ? `围绕「${folderDir || '知识库根目录'}」提问`
                  : '围绕整个知识库提问'}
            </div>
            <div className="chat-page-empty-sub">
              回答只依据本地笔记内容，并在句末用 [[路径]] 标注来源；笔记里没有的内容会明确说明。
            </div>
            <div className="chat-example-list">
              {EXAMPLES[scope].map((example) => (
                <button key={example} className="chat-example" onClick={() => fillExample(example)}>
                  {example}
                </button>
              ))}
            </div>
            {hasKey === false && (
              <button
                className="chat-config-btn"
                onClick={() => useUiStore.getState().setDrawerTab('ai')}
              >
                配置 DeepSeek API Key
              </button>
            )}
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`chat-msg ${message.role}`}>
            <div className="chat-msg-role">{message.role === 'user' ? '我' : 'AI'}</div>
            <div className="chat-msg-bubble">
              {message.role === 'assistant' ? (
                <article
                  className="markdown-body chat-md"
                  dangerouslySetInnerHTML={{ __html: htmlCache[index] ?? '' }}
                />
              ) : (
                <div className="chat-user-text">{message.content}</div>
              )}
              {message.role === 'assistant' &&
                (htmlBlocksCache[index] ?? []).map((code, blockIndex) => (
                  <HtmlPreviewCard key={blockIndex} html={code} />
                ))}
              {message.role === 'assistant' && message.citations && (
                <div className="ai-citation-summary">
                  引用 {message.citations.cited}/参考 {message.citations.total}，未引用{' '}
                  {message.citations.uncited}
                </div>
              )}
              {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
                <div className="ai-sources">
                  {message.sources.slice(0, 8).map((rel) => (
                    <button
                      key={rel}
                      className="ai-source-chip"
                      title={rel}
                      onClick={() => void useDocStore.getState().openFile(rel)}
                    >
                      {rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')}
                    </button>
                  ))}
                  <button
                    className="ai-source-chip reuse-trigger"
                    title="把这些来源记入复用记录"
                    onClick={() => setReusePaths(message.sources ?? [])}
                  >
                    复用
                  </button>
                </div>
              )}
              {message.role === 'assistant' && message.fileOps && message.fileOps.length > 0 && (
                <AiFileOpsCard ops={message.fileOps} />
              )}
              {message.role === 'assistant' && message.usage && <UsageLine usage={message.usage} />}
            </div>
          </div>
        ))}
        {streaming && (
          <div className="chat-msg assistant">
            <div className="chat-msg-role">AI</div>
            <div className="chat-msg-bubble">
              {streamingText ? (
                <article
                  className="markdown-body chat-md"
                  dangerouslySetInnerHTML={{ __html: md.render(streamingText) }}
                />
              ) : (
                <div className="chat-thinking">正在检索相关笔记并生成回答…</div>
              )}
            </div>
          </div>
        )}
        {planning && (
          <div className="chat-msg assistant">
            <div className="chat-msg-role">AI</div>
            <div className="chat-msg-bubble">
              <div className="chat-thinking">正在规划文件改动并准备预览，可能需要几十秒…</div>
            </div>
          </div>
        )}
      </div>

      {error && <div className="chat-page-error">{error}</div>}

      <div className="chat-composer">
        <div
          className="chat-composer-handle"
          role="separator"
          aria-orientation="horizontal"
          title="拖动调整输入框高度，双击复位"
          onPointerDown={composer.onHandlePointerDown}
          onDoubleClick={composer.onHandleDoubleClick}
        >
          <span className="chat-composer-grip" />
        </div>
        <div className="chat-composer-box">
          <textarea
            ref={inputRef}
            className="chat-composer-input"
            style={{ height: composer.height }}
            placeholder={
              scope === 'note' && !activePath
                ? '先打开一篇笔记，或切换问答范围'
                : allowFileOps
                  ? '描述要新建、修改、追加或移动的笔记，Enter 发送，Shift+Enter 换行'
                  : '对当前范围提问，Enter 发送，Shift+Enter 换行'
            }
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={(scope === 'note' && !activePath) || planning}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            }}
          />
          <div className="chat-composer-foot">
            <label
              className={`chat-fileops-toggle${allowFileOps ? ' on' : ''}`}
              title="开启后 AI 只给出文件改动预览，勾选确认后才会写入磁盘"
            >
              <input
                type="checkbox"
                checked={allowFileOps}
                disabled={streaming || planning}
                onChange={(event) =>
                  useChatPageStore.getState().setAllowFileOps(event.target.checked)
                }
              />
              允许改文件
            </label>
            <span className="chat-input-hint">{triggerHint}</span>
            {streaming ? (
              <button className="chat-send-btn stop" onClick={() => useChatPageStore.getState().stop()}>
                停止
              </button>
            ) : (
              <button
                className="chat-send-btn"
                onClick={() => void send()}
                disabled={!text.trim() || planning}
              >
                {planning ? '规划中…' : '发送'}
              </button>
            )}
          </div>
        </div>
      </div>
      {creatorOpen && <PluginCreatorDialog onClose={() => setCreatorOpen(false)} />}
      {reusePaths && <ReuseDialog paths={reusePaths} onClose={() => setReusePaths(null)} />}
    </div>
  )
}
