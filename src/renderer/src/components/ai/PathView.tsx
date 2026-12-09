import { useMemo } from 'react'
import { computeWeaknesses } from '@shared/study-stats'
import { useAiStore } from '../../stores/aiStore'

interface Props {
  onOpenChat: () => void
}

export function PathView({ onOpenChat }: Props): React.JSX.Element {
  const pathData = useAiStore((s) => s.pathData)
  const currentNode = useAiStore((s) => s.currentNode)
  const completed = useAiStore((s) => s.completed)
  const streaming = useAiStore((s) => s.streaming)
  const pathLoading = useAiStore((s) => s.pathLoading)
  const quiz = useAiStore((s) => s.quiz)
  const feynman = useAiStore((s) => s.feynman)
  const logEntries = useAiStore((s) => s.logEntries)
  const reviewAll = useAiStore((s) => s.reviewAll)

  const weaknesses = useMemo(
    () => (pathData ? computeWeaknesses(pathData, logEntries, reviewAll) : []),
    [pathData, logEntries, reviewAll]
  )
  const weakByTitle = new Map(weaknesses.map((item) => [item.node.title, item]))

  if (!pathData) {
    return (
      <div className="ai-hint">
        选择「教材文件夹」后点击生成学习路径，AI 会基于其中的笔记规划由浅入深的学习阶段。
      </div>
    )
  }

  return (
    <div className="ai-path">
      <div className="ai-path-title">{pathData.title}</div>
      {pathData.summary && <div className="ai-path-summary">{pathData.summary}</div>}
      {weaknesses.length > 0 && (
        <div className="ai-weak-suggest">
          <div className="ai-weak-title">薄弱优先（建议顺序）</div>
          {weaknesses.map((item) => (
            <button
              key={item.node.id}
              className="ai-weak-chip"
              title={`错题 ${item.wrongCards} 张；最近检验错题 ${item.lastQuizWrong}/${item.lastQuizTotal}`}
              onClick={() => useAiStore.getState().selectNode(item.node)}
            >
              {item.node.title}
            </button>
          ))}
        </div>
      )}
      {pathData.stages.map((stage, stageIndex) => (
        <div key={`${stageIndex}-${stage.name}`} className="ai-stage">
          <div className="ai-stage-name">
            {stageIndex + 1}. {stage.name}
          </div>
          {stage.goal && <div className="ai-stage-goal">{stage.goal}</div>}
          {stage.nodes.map((node) => {
            const done = completed.includes(node.id)
            const weak = weakByTitle.get(node.title)
            return (
              <div
                key={node.id}
                className={`ai-node ${currentNode?.id === node.id ? 'active' : ''} ${done ? 'done' : ''}`}
                onClick={() => {
                  useAiStore.getState().selectNode(node)
                  onOpenChat()
                }}
              >
                <div className="ai-node-row">
                  <input
                    className="ai-node-check"
                    type="checkbox"
                    checked={done}
                    onClick={(event) => event.stopPropagation()}
                    onChange={() => void useAiStore.getState().toggleNodeDone(node.id)}
                  />
                  <div className="ai-node-title">{node.title}</div>
                  {weak && (
                    <span
                      className="ai-node-weak"
                      title={`错题 ${weak.wrongCards} 张；最近检验错题 ${weak.lastQuizWrong}/${weak.lastQuizTotal}`}
                    >
                      薄弱 {weak.wrongCards + weak.lastQuizWrong}
                    </span>
                  )}
                  <button
                    className="ai-node-quiz ai-node-feynman"
                    disabled={
                      !node.notePath ||
                      streaming ||
                      pathLoading ||
                      Boolean(quiz) ||
                      Boolean(feynman)
                    }
                    title={node.notePath ? '向 AI 复述，对照笔记找遗漏' : '当前节点没有关联笔记'}
                    onClick={(event) => {
                      event.stopPropagation()
                      useAiStore.getState().selectNode(node)
                      useAiStore.getState().startFeynman()
                    }}
                  >
                    复述
                  </button>
                  <button
                    className="ai-node-quiz"
                    disabled={streaming || pathLoading || Boolean(quiz) || Boolean(feynman)}
                    title="生成 3-5 道简答题并判卷"
                    onClick={(event) => {
                      event.stopPropagation()
                      void useAiStore.getState().startQuiz(node)
                    }}
                  >
                    检验
                  </button>
                </div>
                {node.notePath && <div className="ai-node-meta">{node.notePath}</div>}
                {node.why && <div className="ai-node-why">{node.why}</div>}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
