import { describe, expect, it } from 'vitest'
import {
  addUsageTotals,
  buildUsageReport,
  computeUsage,
  emptyUsageTotals,
  estimateCostUsd,
  isPeakTime,
  parseApiUsage
} from '../src/shared/ai-usage'
import type { AiUsage } from '../src/shared/types'

const usage = (costUsd: number, promptTokens = 1000, completionTokens = 500): AiUsage => ({
  promptTokens,
  completionTokens,
  cacheHitTokens: 0,
  cacheMissTokens: promptTokens,
  costUsd
})

describe('isPeakTime', () => {
  it('UTC 周一至周五 01:00–04:00 与 06:00–10:00 为高峰', () => {
    expect(isPeakTime(new Date('2026-12-07T02:30:00Z'))).toBe(true)
    expect(isPeakTime(new Date('2026-12-07T07:30:00Z'))).toBe(true)
    expect(isPeakTime(new Date('2026-12-07T09:59:00Z'))).toBe(true)
  })

  it('区间之外为低谷', () => {
    expect(isPeakTime(new Date('2026-12-07T00:59:00Z'))).toBe(false)
    expect(isPeakTime(new Date('2026-12-07T04:00:00Z'))).toBe(false)
    expect(isPeakTime(new Date('2026-12-07T10:00:00Z'))).toBe(false)
  })

  it('周末全天为低谷', () => {
    expect(isPeakTime(new Date('2026-12-12T02:30:00Z'))).toBe(false)
    expect(isPeakTime(new Date('2026-12-13T07:30:00Z'))).toBe(false)
  })
})

describe('parseApiUsage', () => {
  it('解析官方字段并按需补齐缓存命中/未命中', () => {
    const result = parseApiUsage({
      prompt_tokens: 1000,
      completion_tokens: 200,
      prompt_cache_hit_tokens: 800,
      prompt_cache_miss_tokens: 200
    })
    expect(result).toEqual({
      promptTokens: 1000,
      completionTokens: 200,
      cacheHitTokens: 800,
      cacheMissTokens: 200
    })
  })

  it('缺少 hit 时用 prompt_tokens_details.cached_tokens 兜底，未命中按差值补齐', () => {
    const result = parseApiUsage({
      prompt_tokens: 1000,
      completion_tokens: 100,
      prompt_tokens_details: { cached_tokens: 600 }
    })
    expect(result?.cacheHitTokens).toBe(600)
    expect(result?.cacheMissTokens).toBe(400)
  })

  it('命中与未命中都缺失时全部算未命中', () => {
    const result = parseApiUsage({ prompt_tokens: 500, completion_tokens: 50 })
    expect(result?.cacheHitTokens).toBe(0)
    expect(result?.cacheMissTokens).toBe(500)
  })

  it('非法或不完整数据返回 null', () => {
    expect(parseApiUsage(null)).toBeNull()
    expect(parseApiUsage({ prompt_tokens: 0, completion_tokens: 0 })).toBeNull()
  })
})

describe('estimateCostUsd', () => {
  it('flash 低谷价：每 100 万 token 命中/未命中/输出分别为 0.003/0.15/0.6 美元', () => {
    const offPeak = new Date('2026-12-07T12:00:00Z')
    const cost = estimateCostUsd(
      'deepseek-flash',
      { cacheHitTokens: 1_000_000, cacheMissTokens: 1_000_000, completionTokens: 1_000_000 },
      offPeak
    )
    expect(cost).toBeCloseTo(0.003 + 0.15 + 0.6, 10)
  })

  it('flash 高峰价翻倍', () => {
    const peak = new Date('2026-12-07T02:00:00Z')
    const cost = estimateCostUsd(
      'deepseek-flash',
      { cacheHitTokens: 1_000_000, cacheMissTokens: 0, completionTokens: 0 },
      peak
    )
    expect(cost).toBeCloseTo(0.006, 10)
  })

  it('v4-pro 使用更高价目表', () => {
    const offPeak = new Date('2026-12-07T12:00:00Z')
    const cost = estimateCostUsd(
      'deepseek-v4-pro',
      { cacheHitTokens: 0, cacheMissTokens: 0, completionTokens: 1_000_000 },
      offPeak
    )
    expect(cost).toBeCloseTo(1.98, 10)
  })

  it('未知模型按 flash 计价', () => {
    const offPeak = new Date('2026-12-07T12:00:00Z')
    expect(
      estimateCostUsd('unknown-model', { cacheHitTokens: 0, cacheMissTokens: 1_000_000, completionTokens: 0 }, offPeak)
    ).toBeCloseTo(0.15, 10)
  })
})

describe('computeUsage', () => {
  it('解析成功时附带费用', () => {
    const result = computeUsage(
      'deepseek-flash',
      { prompt_tokens: 1_000_000, completion_tokens: 0, prompt_cache_miss_tokens: 1_000_000 },
      new Date('2026-12-07T12:00:00Z')
    )
    expect(result?.promptTokens).toBe(1_000_000)
    expect(result?.costUsd).toBeCloseTo(0.15, 10)
  })

  it('缺少用量时返回 null', () => {
    expect(computeUsage('deepseek-flash', undefined, new Date())).toBeNull()
  })
})

describe('累计用量', () => {
  it('addUsageTotals 累加次数、token 与费用', () => {
    let totals = emptyUsageTotals()
    totals = addUsageTotals(totals, usage(0.01, 100, 20))
    totals = addUsageTotals(totals, usage(0.02, 200, 40))
    expect(totals).toEqual({ calls: 2, promptTokens: 300, completionTokens: 60, costUsd: 0.03 })
  })

  it('buildUsageReport 只统计本月，今日单独汇总', () => {
    const now = new Date(2026, 11, 9, 12, 0, 0)
    const entries = [
      { at: new Date(2026, 11, 9, 9, 0, 0).getTime(), usage: usage(0.01) },
      { at: new Date(2026, 11, 1, 9, 0, 0).getTime(), usage: usage(0.02) },
      { at: new Date(2026, 10, 20, 9, 0, 0).getTime(), usage: usage(0.04) }
    ]
    const report = buildUsageReport(entries, 'deepseek-flash', now)
    expect(report.today.calls).toBe(1)
    expect(report.today.costUsd).toBeCloseTo(0.01, 10)
    expect(report.month.calls).toBe(2)
    expect(report.month.costUsd).toBeCloseTo(0.03, 10)
    expect(report.model).toBe('deepseek-flash')
  })

  it('没有用量时报表为零值', () => {
    const report = buildUsageReport([], 'deepseek-flash', new Date(2026, 11, 9, 12, 0, 0))
    expect(report.today).toEqual({ calls: 0, promptTokens: 0, completionTokens: 0, costUsd: 0 })
    expect(report.month).toEqual({ calls: 0, promptTokens: 0, completionTokens: 0, costUsd: 0 })
  })
})
