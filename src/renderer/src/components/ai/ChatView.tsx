import { useEffect, useRef, useState } from 'react'
import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'
import { SourcePicker } from './SourcePicker'
import { UsageLine } from './UsageLine'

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
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streamingText])

  const handleSend = async (): Promise<void> => {
    const value = text.trim()
    if (!value) return
    setText('')
    await useAiStore.getState().sendMessage(value)
  }

  return (
    <div className="ai-chat">
      <div className="ai-chat-header">
        <span>对话学习</span>
        {currentNode && (
          <span className="ai-chat-node" title={currentNode.title}>
            {currentNode.title}
          </span>
        )}
      </div>
      <div className="ai-pinned-bar">
        {pinnedSources.length === 0 ? (
          <button className="ai-pinned-add" onClick={() => setPickerOpen(true)}>
            固定参考笔记（2–5 篇）
          </button>
        ) : (
          <>
            <span className="ai-pinned-label">参考</span>
            <div className="ai-pinned-chips">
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
            <button className="ai-pinned-manage" onClick={() => setPickerOpen(true)}>
              调整
            </button>
          </>
        )}
      </div>
      <div className="ai-chat-toolbar">
        <button
          onClick={() => void useAiStore.getState().draftNote()}
          disabled={!currentNode?.notePath || streaming || draftLoading}
          title={currentNode?.notePath ? '让 AI 整篇重写这篇笔记' : '当前节点没有关联笔记'}
        >
          {draftLoading ? '起草中…' : '起草改进'}
        </button>
        <button
          onClick={() => void useAiStore.getState().saveChatToLog()}
          disabled={streaming || logSaving}
          title="把最近一轮问答存入当前学习范围的《学习日志.md》"
        >
          {logSaving ? '保存中…' : '存一轮'}
        </button>
        <button
          onClick={() => void useAiStore.getState().saveSessionToLog()}
          disabled={streaming || logSaving}
          title="把本次会话的全部问答存入《学习日志.md》"
        >
          存整段
        </button>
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
            {message.content}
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
                    {rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')}
                  </button>
                ))}
              </div>
            )}
            {message.role === 'assistant' && message.usage && <UsageLine usage={message.usage} />}
          </div>
        ))}
        {streaming && <div className="ai-bubble assistant">{streamingText || '思考中…'}</div>}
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
      <div className="ai-input-row">
        <textarea
          className="ai-input ai-textarea"
          rows={2}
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
        {streaming ? (
          <button onClick={() => useAiStore.getState().stop()}>停止</button>
        ) : (
          <button onClick={() => void handleSend()} disabled={!currentNode || !text.trim()}>
            发送
          </button>
        )}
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
