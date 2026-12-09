import { useEffect, useState } from 'react'
import type { DailyReviewCandidate } from '@shared/types'
import { selectDailyReview } from '@shared/daily-review'
import { firstPendingNode } from '@shared/progress'
import { toIsoDate } from '@shared/mistake-book'
import { computeStreak } from '@shared/study-stats'
import { api } from '../../api'
import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'

interface Props {
  onOpenChat: () => void
}

export function TodayPanel({ onOpenChat }: Props): React.JSX.Element {
  const pathData = useAiStore((s) => s.pathData)
  const completed = useAiStore((s) => s.completed)
  const reviewDue = useAiStore((s) => s.reviewDue)
  const reviewAll = useAiStore((s) => s.reviewAll)
  const reviewLoading = useAiStore((s) => s.reviewLoading)
  const reviewError = useAiStore((s) => s.reviewError)
  const logEntries = useAiStore((s) => s.logEntries)
  const quiz = useAiStore((s) => s.quiz)
  const feynman = useAiStore((s) => s.feynman)
  const status = useAiStore((s) => s.status)
  const vaultRoot = useVaultStore((s) => s.info?.root)

  const [candidates, setCandidates] = useState<DailyReviewCandidate[]>([])
  const [dailyItems, setDailyItems] = useState<DailyReviewCandidate[]>([])
  const [batch, setBatch] = useState(0)
  const [dailyLoading, setDailyLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setCandidates([])
    setDailyItems([])
    setBatch(0)
    setDailyLoading(Boolean(vaultRoot))
    if (!vaultRoot) return
    api.review
      .dailyCandidates()
      .then((list) => {
        if (cancelled) return
        setCandidates(list)
        setDailyItems(selectDailyReview(list, toIsoDate(new Date()), 0))
        setDailyLoading(false)
      })
      .catch(() => {
        if (!cancelled) setDailyLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [vaultRoot])

  const streak = computeStreak(logEntries, toIsoDate(new Date()))
  const next = pathData ? firstPendingNode(pathData, completed) : null
  const busy = Boolean(quiz || feynman)
  const hasKey = Boolean(status?.hasKey)

  const rotateDaily = (): void => {
    if (candidates.length === 0) return
    const nextBatch = batch + 1
    const today = toIsoDate(new Date())
    const currentPaths = dailyItems.map((item) => item.path)
    let picked = selectDailyReview(candidates, today, nextBatch, currentPaths)
    if (picked.length === 0) picked = selectDailyReview(candidates, today, nextBatch)
    setBatch(nextBatch)
    setDailyItems(picked)
  }

  const continueLearning = (): void => {
    if (!next) return
    useAiStore.getState().selectNode(next.node)
    onOpenChat()
  }

  return (
    <div className="today-panel">
      <div className="today-stats">
        <div className="today-stat">
          <strong>{reviewDue.length}</strong>
          <span>到期复习</span>
        </div>
        <div className="today-stat">
          <strong>{streak}</strong>
          <span>连续学习</span>
        </div>
        <div className="today-stat today-stat-next" title={next?.node.title ?? ''}>
          <strong>{next ? next.node.title : pathData ? '已完成' : '未生成'}</strong>
          <span>下一节点</span>
        </div>
      </div>

      <div className="today-actions">
        <button
          disabled={!hasKey || busy || reviewDue.length === 0}
          onClick={() => {
            const card = reviewDue[0]
            if (card) useAiStore.getState().startReview(card)
          }}
        >
          开始复习
        </button>
        <button disabled={!next || busy} onClick={continueLearning}>
          继续学习
        </button>
        <button
          className="today-secondary"
          disabled={!hasKey || busy || reviewAll.length === 0}
          onClick={() => useAiStore.getState().startMixedQuiz()}
          title="从错题本抽最多 5 题混合测验"
        >
          综合卷
        </button>
      </div>

      {reviewError && <div className="ai-error">{reviewError}</div>}

      <section className="today-section">
        <div className="today-section-head">
          <span>今日回顾</span>
          {dailyItems.length > 0 && (
            <button className="today-link" onClick={rotateDaily}>
              换一批
            </button>
          )}
        </div>
        {dailyLoading ? (
          <div className="panel-empty">正在挑选…</div>
        ) : dailyItems.length === 0 ? (
          <div className="panel-empty">还没有足够旧的笔记可供回顾。</div>
        ) : (
          <div className="today-daily-list">
            {dailyItems.map((item) => (
              <button
                key={item.path}
                className="today-daily-item"
                title={item.path}
                onClick={() => void useDocStore.getState().openFile(item.path)}
              >
                <span>{item.title}</span>
                <span className="today-daily-path">{item.path}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="today-section">
        <div className="today-section-head">
          <span>待复习错题{reviewLoading ? '（…）' : `（${reviewDue.length}）`}</span>
        </div>
        {!reviewLoading && reviewDue.length === 0 ? (
          <div className="panel-empty">暂无到期错题。</div>
        ) : reviewDue.length > 0 ? (
          <details className="today-review-details">
            <summary>展开待复习列表</summary>
            <div className="ai-review-list">
              {reviewDue.map((card) => (
                <div key={card.meta.id} className="ai-review-item">
                  <button
                    className="ai-review-main"
                    disabled={busy}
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
          </details>
        ) : null}
      </section>
    </div>
  )
}
