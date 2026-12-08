import { describe, expect, it } from 'vitest'
import { addDays, intervalForLevel, nextReview, toIsoDate } from '../src/shared/mistake-book'

describe('间隔调度', () => {
  it('level 对应 1/3/7/14 天', () => {
    expect(intervalForLevel(0)).toBe(1)
    expect(intervalForLevel(1)).toBe(3)
    expect(intervalForLevel(2)).toBe(7)
    expect(intervalForLevel(3)).toBe(14)
    expect(intervalForLevel(9)).toBe(14)
    expect(intervalForLevel(-1)).toBe(1)
  })

  it('答对逐级延长，封顶 3 级', () => {
    expect(nextReview(0, 'correct', '2026-12-08')).toEqual({ level: 1, due: '2026-12-11' })
    expect(nextReview(1, 'correct', '2026-12-08')).toEqual({ level: 2, due: '2026-12-15' })
    expect(nextReview(2, 'correct', '2026-12-08')).toEqual({ level: 3, due: '2026-12-22' })
    expect(nextReview(3, 'correct', '2026-12-08')).toEqual({ level: 3, due: '2026-12-22' })
  })

  it('答错或部分正确回到 0 级，次日再来', () => {
    expect(nextReview(2, 'wrong', '2026-12-08')).toEqual({ level: 0, due: '2026-12-09' })
    expect(nextReview(2, 'partial', '2026-12-08')).toEqual({ level: 0, due: '2026-12-09' })
    expect(nextReview(0, 'wrong', '2026-12-08')).toEqual({ level: 0, due: '2026-12-09' })
  })
})

describe('日期工具', () => {
  it('addDays 跨月跨年', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('toIsoDate 使用本地日期', () => {
    expect(toIsoDate(new Date(2026, 11, 8))).toBe('2026-12-08')
    expect(toIsoDate(new Date(2026, 0, 1))).toBe('2026-01-01')
  })
})
