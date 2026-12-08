import { firstPendingNode } from '@shared/progress'
import { toIsoDate } from '@shared/mistake-book'
import { computeStreak } from '@shared/study-stats'
import { useAiStore } from '../../stores/aiStore'

export function TodayPanel(): React.JSX.Element {
  const pathData = useAiStore((s) => s.pathData)
  const completed = useAiStore((s) => s.completed)
  const reviewDue = useAiStore((s) => s.reviewDue)
  const logEntries = useAiStore((s) => s.logEntries)
  const quiz = useAiStore((s) => s.quiz)
  const status = useAiStore((s) => s.status)

  const streak = computeStreak(logEntries, toIsoDate(new Date()))
  const next = pathData ? firstPendingNode(pathData, completed) : null

  return (
    <div className="ai-today">
      <div className="ai-today-title">今日</div>
      <div className="ai-today-row">
        <span>到期复习 {reviewDue.length} 张</span>
        <button
          disabled={!status?.hasKey || Boolean(quiz) || reviewDue.length === 0}
          onClick={() => {
            const card = reviewDue[0]
            if (card) useAiStore.getState().startReview(card)
          }}
        >
          开始复习
        </button>
      </div>
      <div className="ai-today-row">
        <span>
          {next
            ? `下一节点：${next.stageName} › ${next.node.title}`
            : pathData
              ? '路径已全部完成'
              : '还没有学习路径'}
        </span>
        {next && (
          <button onClick={() => useAiStore.getState().selectNode(next.node)}>继续学习</button>
        )}
      </div>
      <div className="ai-today-row">
        <span>连续学习 {streak} 天</span>
      </div>
    </div>
  )
}
