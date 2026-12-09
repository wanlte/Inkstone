import { describe, expect, it } from 'vitest'
import { DAILY_REVIEW_SIZE, selectDailyReview } from '../src/shared/daily-review'
import type { DailyReviewCandidate } from '../src/shared/types'

const TODAY = '2026-12-08'
const TODAY_MS = new Date(`${TODAY}T00:00:00`).getTime()
const DAY_MS = 24 * 60 * 60 * 1000

function item(
  name: string,
  daysAgo: number,
  linkCount = 0
): DailyReviewCandidate {
  return {
    path: `${name}.md`,
    title: name,
    mtime: TODAY_MS - daysAgo * DAY_MS,
    linkCount
  }
}

describe('selectDailyReview', () => {
  it('只挑选 7 天以前的笔记', () => {
    const candidates = [item('旧笔记', 8, 0), item('新笔记', 6, 0)]
    const picked = selectDailyReview(candidates, TODAY)
    expect(picked.map((entry) => entry.title)).toEqual(['旧笔记'])
  })

  it('同一天同一批次结果稳定', () => {
    const candidates = Array.from({ length: 10 }, (_, index) => item(`笔记${index}`, 10, 0))
    const first = selectDailyReview(candidates, TODAY, 0).map((entry) => entry.path)
    const second = selectDailyReview([...candidates].reverse(), TODAY, 0).map(
      (entry) => entry.path
    )
    expect(first).toEqual(second)
    expect(first).toHaveLength(DAILY_REVIEW_SIZE)
  })

  it('换一批会排除当前批次', () => {
    const candidates = Array.from({ length: 12 }, (_, index) => item(`笔记${index}`, 10, 0))
    const first = selectDailyReview(candidates, TODAY, 0)
    const second = selectDailyReview(
      candidates,
      TODAY,
      1,
      first.map((entry) => entry.path)
    )
    const firstPaths = new Set(first.map((entry) => entry.path))
    expect(second).toHaveLength(DAILY_REVIEW_SIZE)
    expect(second.every((entry) => !firstPaths.has(entry.path))).toBe(true)
  })

  it('优先从链接数更低的笔记中选', () => {
    const candidates = Array.from({ length: 61 }, (_, index) => item(`低链接${index}`, 10, 0))
    candidates.push(item('高链接', 10, 99))
    const picked = selectDailyReview(candidates, TODAY)
    expect(picked).toHaveLength(DAILY_REVIEW_SIZE)
    expect(picked.some((entry) => entry.title === '高链接')).toBe(false)
  })

  it('没有候选时返回空数组', () => {
    expect(selectDailyReview([], TODAY)).toEqual([])
    expect(selectDailyReview([item('新笔记', 1)], TODAY)).toEqual([])
  })
})
