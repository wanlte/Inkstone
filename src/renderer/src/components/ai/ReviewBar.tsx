import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'

export function ReviewBar(): React.JSX.Element {
  const due = useAiStore((s) => s.reviewDue)
  const all = useAiStore((s) => s.reviewAll)
  const loading = useAiStore((s) => s.reviewLoading)
  const error = useAiStore((s) => s.reviewError)
  const quiz = useAiStore((s) => s.quiz)

  return (
    <div className="ai-review-bar">
      <div className="ai-review-title">
        <span>待复习（{loading ? '…' : due.length}）</span>
        <button
          className="ai-review-mixed"
          disabled={Boolean(quiz) || all.length === 0}
          onClick={() => useAiStore.getState().startMixedQuiz()}
          title="从错题本抽最多 5 题混合测验"
        >
          综合卷
        </button>
      </div>
      {error && <div className="ai-error">{error}</div>}
      {!loading && due.length === 0 && <div className="ai-review-empty">暂无到期错题</div>}
      {due.length > 0 && (
        <div className="ai-review-list">
          {due.map((card) => (
            <div key={card.meta.id} className="ai-review-item">
              <button
                className="ai-review-main"
                disabled={Boolean(quiz)}
                onClick={() => useAiStore.getState().startReview(card)}
                title={card.question}
              >
                <span className="ai-review-q">{card.question}</span>
                <span className="ai-review-due">{card.meta.due}</span>
                {card.meta.nodeTitle && (
                  <span className="ai-review-node">{card.meta.nodeTitle}</span>
                )}
              </button>
              {card.meta.notePath && (
                <button
                  className="ai-review-note"
                  title={card.meta.notePath}
                  onClick={() => {
                    const notePath = card.meta.notePath
                    if (notePath) void useDocStore.getState().openFile(notePath)
                  }}
                >
                  去笔记
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
