import { describe, expect, it } from 'vitest'
import { parseQuizGrade, parseQuizQuestions } from '../src/main/services/quiz-service'
import { advanceQuiz, summarizeQuiz, SKIPPED_ANSWER, type QuizSession } from '../src/shared/quiz'

describe('parseQuizQuestions', () => {
  it('解析代码块包裹的 JSON 并补全 id', () => {
    const raw = [
      '```json',
      '{"questions":[{"question":"什么是快重传？","referenceAnswer":"连续三个重复确认后立即重传。"}]}',
      '```'
    ].join('\n')
    const questions = parseQuizQuestions(raw)
    expect(questions).toHaveLength(1)
    expect(questions[0]).toMatchObject({
      id: 'q1',
      question: '什么是快重传？',
      referenceAnswer: '连续三个重复确认后立即重传。'
    })
  })

  it('缺参考答案的题目被剔除', () => {
    const raw = JSON.stringify({
      questions: [
        { question: '有答案', referenceAnswer: 'A' },
        { question: '没答案' },
        { referenceAnswer: '只有答案' }
      ]
    })
    expect(parseQuizQuestions(raw)).toHaveLength(1)
  })

  it('超过 5 题截断', () => {
    const questions = Array.from({ length: 7 }, (_, index) => ({
      question: `Q${index}`,
      referenceAnswer: `A${index}`
    }))
    expect(parseQuizQuestions(JSON.stringify({ questions }))).toHaveLength(5)
  })

  it('没有有效题目或非 JSON 时抛出中文错误', () => {
    expect(() => parseQuizQuestions('抱歉，无法出题')).toThrow('没有返回有效题目')
    expect(() => parseQuizQuestions('{"questions":[]}')).toThrow('没有返回有效题目')
    expect(() => parseQuizQuestions('{"questions": broken')).toThrow('没有返回有效题目')
  })
})

describe('parseQuizGrade', () => {
  it('合法判卷结果原样解析', () => {
    const grade = parseQuizGrade(
      '{"verdict":"wrong","feedback":"遗漏了阈值调整。","missing":["阈值","轮换"]}'
    )
    expect(grade).toEqual({
      verdict: 'wrong',
      feedback: '遗漏了阈值调整。',
      missing: ['阈值', '轮换']
    })
  })

  it('未知 verdict 归为 partial，missing 非数组容错', () => {
    const grade = parseQuizGrade('{"verdict":"maybe","feedback":"","missing":"x"}')
    expect(grade.verdict).toBe('partial')
    expect(grade.feedback).toBe('（AI 未给出反馈）')
    expect(grade.missing).toEqual([])
  })

  it('非 JSON 抛出中文错误', () => {
    expect(() => parseQuizGrade('我觉得答得不错')).toThrow('无法解析')
  })
})

describe('quiz 会话推进与计分', () => {
  function makeSession(): QuizSession {
    return {
      mode: 'quiz',
      nodeTitle: 'TCP',
      notePath: 'a.md',
      questions: [
        { id: 'q1', question: 'Q1', referenceAnswer: 'A1' },
        { id: 'q2', question: 'Q2', referenceAnswer: 'A2' },
        { id: 'q3', question: 'Q3', referenceAnswer: 'A3' }
      ],
      answers: ['', '', ''],
      grades: [
        { verdict: 'correct', feedback: '', missing: [] },
        null,
        { verdict: 'wrong', feedback: '', missing: [] }
      ],
      index: 0,
      phase: 'feedback'
    }
  }

  it('summarizeQuiz 统计对/部分/错', () => {
    expect(summarizeQuiz(makeSession())).toEqual({ total: 3, correct: 1, partial: 0, wrong: 1 })
  })

  it('advanceQuiz 推进到下一题或结束', () => {
    const session = makeSession()
    expect(advanceQuiz(session).index).toBe(1)
    expect(advanceQuiz(session).phase).toBe('answering')
    const last = { ...session, index: 2 }
    expect(advanceQuiz(last).phase).toBe('finished')
  })

  it('跳过的题目按 wrong 计入汇总', () => {
    const session: QuizSession = {
      mode: 'quiz',
      nodeTitle: 'n',
      notePath: '',
      questions: [{ id: 'q1', question: 'q', referenceAnswer: 'a' }],
      answers: [SKIPPED_ANSWER],
      grades: [{ verdict: 'wrong', feedback: '（本题已跳过，未作答）', missing: [] }],
      index: 0,
      phase: 'feedback'
    }
    expect(summarizeQuiz(session)).toEqual({ total: 1, correct: 0, partial: 0, wrong: 1 })
  })
})
