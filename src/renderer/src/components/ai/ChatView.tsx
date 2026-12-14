import { useEffect, useMemo, useRef, useState } from 'react'
import MarkdownIt from 'markdown-it'
import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'
import { useDragHeight } from '../../lib/use-drag-height'
import { SourcePicker } from './SourcePicker'
import { UsageLine } from './UsageLine'

const md = new MarkdownIt({ html: false, linkify: false, breaks: true })

function baseTitle(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

export function ChatView(): React.JSX.Element {
  const currentNode = useAiStore((s) => s.currentNode)
  const messages = useAiStore((s) => s.messages)
  const streamingText = useAiStore((s) => s.streamingText)
  const streaming = useAiStore((s) => s.streaming)
  const chatError = useAiStore((s) => s.chatError)
  const draft = useAiStore((s) => s.draft)
  const draftLoading = useAiStore((s) => s.draftLoading)
  const draftError = useAiStore((s) => s.draftError)
  const logSaving = useAiStore((s) => s.logSaving)
  const logNotice = useAiStore((s) => s.logNotice)
  const pinnedSources = useAiStore((s) => s.pinnedSources)
  const [text, setText] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const composer = useDragHeight({
    storageKey: 'lkb-ai-composer-h',
    min: 56,
    max: 260,
    initial: 76
  })

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streamingText])

  // 菜单打开时点击别处关闭
  useEffect(() => {
    if (!menuOpen) return
    const close = (): void => setMenuOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpen])

  const htmlCache = useMemo(
    () => messages.map((message) => (message.role === 'assistant' ? md.render(message.content) : '')),
    [messages]
  )

  const handleSend = async (): Promise<void> => {
    const value = text.trim()
    if (!value) return
    setText('')
    await useAiStore.getState().sendMessage(value)
  }

  return (
    <div className="ai-chat">
      <div className="ai-chat-head">
        <span className="ai-chat-title">对话</span>
        {currentNode && (
          <span className="ai-chat-node" title={currentNode.title}>
            {currentNode.title}
          </span>
        )}
        <span className="spacer" />
        <button
          className={`ai-icon-btn${pinnedSources.length > 0 ? ' active' : ''}`}
          title={
            pinnedSources.length > 0
              ? `已固定 ${pinnedSources.length} 篇参考笔记，点击调整`
              : '固定 2–5 篇参考笔记'
          }
          onClick={() => setPickerOpen(true)}
        >
          参考{pinnedSources.length > 0 ? ` ${pinnedSources.length}` : ''}
        </button>
        <div className="ai-more">
          <button
            className="ai-icon-btn"
            title="更多操作"
            onClick={(event) => {
              event.stopPropagation()
              setMenuOpen((open) => !open)
            }}
          >
            ⋯
          </button>
          {menuOpen && (
            <div className="ai-more-menu" onClick={(event) => event.stopPropagation()}>
              <button
                disabled={!currentNode?.notePath || streaming || draftLoading}
                title={currentNode?.notePath ? '让 AI 整篇重写这篇笔记' : '当前节点没有关联笔记'}
                onClick={() => {
                  setMenuOpen(false)
                  void useAiStore.getState().draftNote()
                }}
              >
                {draftLoading ? '起草中…' : '起草改进'}
              </button>
              <button
                disabled={streaming || logSaving}
                title="把最近一轮问答存入当前学习范围的《学习日志.md》"
                onClick={() => {
                  setMenuOpen(false)
                  void useAiStore.getState().saveChatToLog()
                }}
              >
                {logSaving ? '保存中…' : '存一轮'}
              </button>
              <button
                disabled={streaming || logSaving}
                title="把本次会话的全部问答存入《学习日志.md》"
                onClick={() => {
                  setMenuOpen(false)
                  void useAiStore.getState().saveSessionToLog()
                }}
              >
                存整段
              </button>
            </div>
          )}
        </div>
      </div>

      {logNotice && <div className="ai-log-notice">{logNotice}</div>}

      <div className="ai-messages" ref={listRef}>
        {messages.length === 0 && !streaming && (
          <div className="ai-hint">
            {currentNode ? '直接回答上面的检验问题，或向 AI 提问。' : '先在上方学习路径中选择一个节点。'}
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`ai-bubble ${message.role}`}>
            {message.role === 'assistant' ? (
              <article
                className="markdown-body chat-md"
                dangerouslySetInnerHTML={{ __html: htmlCache[index] ?? '' }}
              />
            ) : (
              message.content
            )}
            {message.role === 'assistant' && message.citations && (
              <div className="ai-citation-summary">
                引用 {message.citations.cited}/参考 {message.citations.total}，未引用{' '}
                {message.citations.uncited}
              </div>
            )}
            {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
              <div className="ai-sources">
                {message.sources.slice(0, 6).map((rel) => (
                  <button
                    key={rel}
                    className="ai-source-chip"
                    title={rel}
                    onClick={() => void useDocStore.getState().openFile(rel)}
                  >
                    {baseTitle(rel)}
                  </button>
                ))}
              </div>
            )}
            {message.role === 'assistant' && message.usage && <UsageLine usage={message.usage} />}
          </div>
        ))}
        {streaming && (
          <div className="ai-bubble assistant">
            {streamingText ? (
              <article
                className="markdown-body chat-md"
                dangerouslySetInnerHTML={{ __html: md.render(streamingText) }}
              />
            ) : (
              '思考中…'
            )}
          </div>
        )}
      </div>

      {draft && (
        <div className="ai-draft-card">
          <div className="ai-draft-title">笔记改进提案：{draft.rel}</div>
          {draft.summary && <div className="ai-draft-summary">{draft.summary}</div>}
          <pre className="ai-draft-preview">{draft.content}</pre>
          <div className="ai-draft-actions">
            <button onClick={() => void useAiStore.getState().applyDraft()}>应用到笔记</button>
            <button onClick={() => useAiStore.getState().discardDraft()}>放弃</button>
          </div>
        </div>
      )}
      {draftError && <div className="ai-error">{draftError}</div>}
      {chatError && <div className="ai-error">{chatError}</div>}

      <div className="ai-composer">
        <div
          className="ai-composer-handle"
          role="separator"
          aria-orientation="horizontal"
          title="拖动调整输入框高度，双击复位"
          onPointerDown={composer.onHandlePointerDown}
          onDoubleClick={composer.onHandleDoubleClick}
        >
          <span className="ai-composer-grip" />
        </div>
        <div className="ai-composer-box">
          {pinnedSources.length > 0 && (
            <div className="ai-composer-chips">
              {pinnedSources.map((rel) => (
                <button
                  key={rel}
                  className="ai-pinned-chip"
                  title={rel}
                  onClick={() => void useDocStore.getState().openFile(rel)}
                >
                  {baseTitle(rel)}
                </button>
              ))}
            </div>
          )}
          <textarea
            className="ai-composer-input"
            style={{ height: composer.height }}
            placeholder={currentNode ? '输入问题或回答，Enter 发送' : '先在路径中选择一个学习节点'}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void handleSend()
              }
            }}
            disabled={!currentNode}
          />
          <div className="ai-composer-foot">
            <span className="ai-composer-hint">Shift+Enter 换行</span>
            {streaming ? (
              <button className="ai-send-btn stop" onClick={() => useAiStore.getState().stop()}>
                停止
              </button>
            ) : (
              <button
                className="ai-send-btn"
                onClick={() => void handleSend()}
                disabled={!currentNode || !text.trim()}
              >
                发送
              </button>
            )}
          </div>
        </div>
      </div>

      {pickerOpen && (
        <SourcePicker
          initial={pinnedSources}
          onClose={() => setPickerOpen(false)}
          onSave={(paths) => {
            useAiStore.getState().setPinnedSources(paths)
            setPickerOpen(false)
          }}
        />
      )}
    </div>
  )
}
