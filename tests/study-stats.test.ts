import { describe, expect, it } from 'vitest'
import {
  computeStreak,
  computeWeaknesses,
  latestQuizByNode
} from '../src/shared/study-stats'
import type { LogChatEntry, LogQuizEntry } from '../src/shared/learning-log'
import type { MistakeCard } from '../src/shared/mistake-book'
import type { LearningPath } from '../src/shared/types'

const chat = (time: string): LogChatEntry => ({ time, nodeTitle: 'n', question: 'q', answer: 'a' })

const quiz = (
  time: string,
  correct: number,
  total: number,
  wrong: number,
  nodeTitle = 'n'
): LogQuizEntry => ({ time, nodeTitle, correct, total, partial: 0, wrong, lines: [] })

describe('computeStreak', () => {
  it('今天有记录连续 3 天', () => {
    expect(
      computeStreak(
        [chat('2026-12-08 10:00'), chat('2026-12-07 10:00'), chat('2026-12-06 10:00')],
        '2026-12-08'
      )
    ).toBe(3)
  })

  it('今天无记录但昨天有，从昨天起算', () => {
    expect(computeStreak([chat('2026-12-07 10:00'), chat('2026-12-06 10:00')], '2026-12-08')).toBe(2)
  })

  it('中断两天为 0，空日志为 0', () => {
    expect(computeStreak([chat('2026-12-05 10:00')], '2026-12-08')).toBe(0)
    expect(computeStreak([], '2026-12-08')).toBe(0)
  })
})

it('latestQuizByNode 取同一节点最新一次检验', () => {
  const map = latestQuizByNode([
    quiz('2026-12-07 10:00', 1, 3, 2),
    chat('2026-12-07 11:00'),
    quiz('2026-12-08 10:00', 3, 3, 0)
  ])
  expect(map.get('n')?.correct).toBe(3)
})

describe('computeWeaknesses', () => {
  const pathData: LearningPath = {
    title: 't',
    summary: '',
    stages: [
      {
        name: 'S1',
        goal: '',
        nodes: [
          { id: 'n1', title: 'TCP', notePath: '', why: '' },
          { id: 'n2', title: 'IP', notePath: '', why: '' }
        ]
      }
    ]
  }

  it('汇总错题卡与最近检验，按薄弱排序', () => {
    const card: MistakeCard = {
      meta: { id: 'm1', level: 0, due: '2026-12-09', nodeTitle: 'TCP' },
      question: 'q',
      referenceAnswer: 'a',
      userAnswer: 'u',
      feedback: 'f',
      verdict: 'wrong',
      created: '2026-12-08'
    }
    const result = computeWeaknesses(pathData, [quiz('2026-12-08 10:00', 1, 3, 2, 'TCP')], [card])
    expect(result).toHaveLength(1)
    expect(result[0]?.node.title).toBe('TCP')
    expect(result[0]?.wrongCards).toBe(1)
    expect(result[0]?.lastQuizWrong).toBe(2)
    expect(result[0]?.lastQuizTotal).toBe(3)
  })

  it('没有错题与检验记录时返回空', () => {
    expect(computeWeaknesses(pathData, [], [])).toEqual([])
  })
})
