import type { QuizGrade, QuizQuestion } from './types'

export const SKIPPED_ANSWER = '（未作答）'

export type QuizPhase = 'loading' | 'answering' | 'grading' | 'feedback' | 'finished'

export interface QuizSession {
  mode: 'quiz' | 'review' | 'mixed'
  nodeTitle: string
  notePath: string
  reviewCardId?: string
  questions: QuizQuestion[]
  answers: string[]
  grades: Array<QuizGrade | null>
  index: number
  phase: QuizPhase
}

export interface QuizSummary {
  total: number
  correct: number
  partial: number
  wrong: number
}

export function summarizeQuiz(session: QuizSession): QuizSummary {
  const summary: QuizSummary = {
    total: session.questions.length,
    correct: 0,
    partial: 0,
    wrong: 0
  }
  for (const grade of session.grades) {
    if (!grade) continue
    if (grade.verdict === 'correct') summary.correct++
    else if (grade.verdict === 'partial') summary.partial++
    else summary.wrong++
  }
  return summary
}

export function advanceQuiz(session: QuizSession): QuizSession {
  const nextIndex = session.index + 1
  if (nextIndex >= session.questions.length) {
    return { ...session, phase: 'finished' }
  }
  return { ...session, index: nextIndex, phase: 'answering' }
}
