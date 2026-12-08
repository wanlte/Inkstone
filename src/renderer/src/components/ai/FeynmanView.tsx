import { useEffect, useState } from 'react'
import { useAiStore } from '../../stores/aiStore'

export function FeynmanView(): React.JSX.Element {
  const feynman = useAiStore((s) => s.feynman)
  const error = useAiStore((s) => s.feynmanError)
  const notice = useAiStore((s) => s.feynmanNotice)
  const [text, setText] = useState('')

  useEffect(() => {
    setText('')
  }, [feynman?.notePath])

  if (!feynman) {
    return <div className="ai-hint">选择带笔记的学习节点，点击「复述」开始练习。</div>
  }

  return (
    <div className="ai-feynman">
      <div className="ai-quiz-header">
        <span>复述练习：{feynman.nodeTitle || '未命名节点'}</span>
        <button className="ai-quiz-close" onClick={() => useAiStore.getState().closeFeynman()}>
          关闭
        </button>
      </div>
      <div className="ai-quiz-meta">{feynman.notePath}</div>

      {feynman.phase === 'writing' && (
        <>
          <div className="ai-hint">用你自己的话把这部分内容讲一遍，AI 会对照笔记找遗漏。</div>
          <textarea
            className="ai-input ai-textarea ai-quiz-answer"
            rows={6}
            placeholder="我的复述……"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="ai-quiz-actions">
            <button
              onClick={() => void useAiStore.getState().submitFeynman(text)}
              disabled={!text.trim()}
            >
              提交复述
            </button>
          </div>
        </>
      )}

      {feynman.phase === 'judging' && <div className="ai-hint">正在对照笔记判漏…</div>}

      {feynman.phase === 'review' && (
        <>
          {feynman.gaps.length > 0 ? (
            <>
              <div className="ai-quiz-verdict">遗漏与讲错</div>
              <ul className="ai-feynman-gaps">
                {feynman.gaps.map((gap, index) => (
                  <li key={index}>{gap}</li>
                ))}
              </ul>
            </>
          ) : (
            <div className="ai-hint">没有发现明显遗漏。</div>
          )}
          <div className="ai-quiz-comment">{feynman.feedback}</div>
          <pre className="ai-feynman-preview">{feynman.appendix}</pre>
          <div className="ai-quiz-actions">
            <button onClick={() => void useAiStore.getState().applyFeynman()}>追加到笔记</button>
            <button onClick={() => useAiStore.getState().closeFeynman()}>放弃</button>
          </div>
        </>
      )}

      {feynman.phase === 'done' && (
        <div className="ai-quiz-result">
          {notice && <div className="ai-quiz-notice">{notice}</div>}
          <div className="ai-quiz-actions">
            <button onClick={() => useAiStore.getState().closeFeynman()}>完成</button>
          </div>
        </div>
      )}

      {error && <div className="ai-error">{error}</div>}
    </div>
  )
}
