import { useEffect, useState } from 'react'
import { useAiStore } from '../../stores/aiStore'

const VERDICT_LABEL: Record<string, string> = {
  correct: '答对',
  partial: '部分正确',
  wrong: '答错'
}

export function QuizView(): React.JSX.Element {
  const quiz = useAiStore((s) => s.quiz)
  const quizError = useAiStore((s) => s.quizError)
  const quizNotice = useAiStore((s) => s.quizNotice)
  const reviewDueCount = useAiStore((s) => s.reviewDue.length)
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    setAnswer('')
  }, [quiz?.index, quiz?.reviewCardId])

  if (!quiz) {
    return <div className="ai-hint">选择学习节点旁的「检验」开始答题，或从「待复习」列表进入复习。</div>
  }

  const question = quiz.questions[quiz.index]
  const grade = quiz.grades[quiz.index] ?? null
  const isLast = quiz.index + 1 >= quiz.questions.length
  const correctCount = quiz.grades.filter((item) => item?.verdict === 'correct').length

  return (
    <div className="ai-quiz">
      <div className="ai-quiz-header">
        <span>
          {quiz.mode === 'review' ? '复习' : quiz.mode === 'mixed' ? '综合卷' : '检验'}：
          {quiz.nodeTitle || '未命名节点'}
        </span>
        <button className="ai-quiz-close" onClick={() => useAiStore.getState().closeQuiz()}>
          关闭
        </button>
      </div>

      {quiz.phase === 'loading' && <div className="ai-hint">正在出题…</div>}

      {quiz.phase !== 'loading' && question && (
        <>
          <div className="ai-quiz-progress">
            第 {quiz.index + 1} / {quiz.questions.length} 题
            {quiz.mode === 'review' ? ' · 复习' : ''}
          </div>
          <div className="ai-quiz-card">
            <div className="ai-quiz-question">{question.question}</div>
            {question.notePath && <div className="ai-quiz-meta">{question.notePath}</div>}
          </div>
        </>
      )}

      {(quiz.phase === 'answering' || quiz.phase === 'grading' || quiz.phase === 'feedback') &&
        question && (
          <>
            <textarea
              className="ai-input ai-textarea ai-quiz-answer"
              rows={4}
              placeholder="写下你的回答，尽量覆盖关键点"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              disabled={quiz.phase !== 'answering'}
            />
            {quiz.phase === 'grading' && <div className="ai-hint">正在判卷…</div>}
            {quiz.phase === 'feedback' && grade && (
              <div className={`ai-quiz-feedback ${grade.verdict}`}>
                <div className="ai-quiz-verdict">{VERDICT_LABEL[grade.verdict]}</div>
                <div className="ai-quiz-comment">{grade.feedback}</div>
                {grade.missing.length > 0 && (
                  <ul className="ai-quiz-missing">
                    {grade.missing.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                )}
                <details className="ai-quiz-ref">
                  <summary>参考答案</summary>
                  <div className="ai-quiz-ref-body">{question.referenceAnswer}</div>
                </details>
              </div>
            )}
            <div className="ai-quiz-actions">
              {quiz.phase === 'answering' && (
                <>
                  <button
                    onClick={() => void useAiStore.getState().submitQuizAnswer(answer)}
                    disabled={!answer.trim()}
                  >
                    提交作答
                  </button>
                  <button
                    className="ai-quiz-skip"
                    onClick={() => useAiStore.getState().skipQuizQuestion()}
                  >
                    不会，跳过
                  </button>
                </>
              )}
              {quiz.phase === 'feedback' &&
                (quiz.mode === 'review' ? (
                  <button onClick={() => void useAiStore.getState().finishQuiz()}>提交结果</button>
                ) : isLast ? (
                  <button onClick={() => void useAiStore.getState().finishQuiz()}>查看结果</button>
                ) : (
                  <button onClick={() => useAiStore.getState().nextQuizQuestion()}>下一题</button>
                ))}
            </div>
          </>
        )}

      {quiz.phase === 'finished' && (
        <div className="ai-quiz-result">
          {quiz.mode !== 'review' && (
            <div className="ai-quiz-score">
              得分 {correctCount}/{quiz.questions.length}
            </div>
          )}
          {quizNotice && <div className="ai-quiz-notice">{quizNotice}</div>}
          {quiz.mode !== 'review' && reviewDueCount > 0 && (
            <button
              className="ai-quiz-review-btn"
              onClick={() => {
                useAiStore.getState().closeQuiz()
                document.querySelector('.ai-review-bar')?.scrollIntoView({ behavior: 'smooth' })
              }}
            >
              去复习错题
            </button>
          )}
          <div className="ai-quiz-actions">
            {quiz.mode === 'quiz' && (
              <button onClick={() => void useAiStore.getState().regenerateQuiz()}>重新出题</button>
            )}
            {quiz.mode === 'mixed' && (
              <button onClick={() => useAiStore.getState().startMixedQuiz()}>再抽一卷</button>
            )}
            <button onClick={() => useAiStore.getState().closeQuiz()}>完成</button>
          </div>
        </div>
      )}

      {quizError && <div className="ai-error">{quizError}</div>}
    </div>
  )
}
