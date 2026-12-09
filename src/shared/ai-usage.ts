import type { AiUsage, AiUsageReport, AiUsageTotals } from './types'

interface PriceTable {
  hit: [number, number]
  miss: [number, number]
  output: [number, number]
}

const PRICES: Record<string, PriceTable> = {
  'deepseek-flash': {
    hit: [0.003, 0.006],
    miss: [0.15, 0.3],
    output: [0.6, 1.2]
  },
  'deepseek-v4-pro': {
    hit: [0.022, 0.044],
    miss: [0.66, 1.32],
    output: [1.98, 3.96]
  }
}

const DEFAULT_MODEL = 'deepseek-flash'

function toInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

/** DeepSeek 高峰时段：UTC 周一至周五 01:00–04:00 与 06:00–10:00（未处理中国法定节假日） */
export function isPeakTime(at: Date): boolean {
  const day = at.getUTCDay()
  if (day === 0 || day === 6) return false
  const hour = at.getUTCHours()
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10)
}

export function parseApiUsage(raw: unknown): {
  promptTokens: number
  completionTokens: number
  cacheHitTokens: number
  cacheMissTokens: number
} | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const promptTokens = toInt(record.prompt_tokens)
  const completionTokens = toInt(record.completion_tokens)
  if (promptTokens === 0 && completionTokens === 0) return null

  const details =
    record.prompt_tokens_details && typeof record.prompt_tokens_details === 'object'
      ? (record.prompt_tokens_details as Record<string, unknown>)
      : null
  let cacheHitTokens = toInt(record.prompt_cache_hit_tokens ?? details?.cached_tokens)
  let cacheMissTokens = toInt(record.prompt_cache_miss_tokens)

  if (cacheHitTokens + cacheMissTokens !== promptTokens) {
    if (cacheMissTokens === 0) cacheMissTokens = Math.max(promptTokens - cacheHitTokens, 0)
    else if (cacheHitTokens === 0) cacheHitTokens = Math.max(promptTokens - cacheMissTokens, 0)
  }

  cacheHitTokens = Math.min(cacheHitTokens, promptTokens)
  cacheMissTokens = Math.min(cacheMissTokens, promptTokens)

  return { promptTokens, completionTokens, cacheHitTokens, cacheMissTokens }
}

export function estimateCostUsd(
  model: string,
  usage: { cacheHitTokens: number; cacheMissTokens: number; completionTokens: number },
  at: Date
): number {
  const price = PRICES[model] ?? PRICES[DEFAULT_MODEL]
  const tier = isPeakTime(at) ? 1 : 0
  return (
    (usage.cacheHitTokens * price.hit[tier] +
      usage.cacheMissTokens * price.miss[tier] +
      usage.completionTokens * price.output[tier]) /
    1_000_000
  )
}

export function computeUsage(model: string, raw: unknown, at: Date): AiUsage | null {
  const parsed = parseApiUsage(raw)
  if (!parsed) return null
  return {
    ...parsed,
    costUsd: estimateCostUsd(model, parsed, at)
  }
}

export function emptyUsageTotals(): AiUsageTotals {
  return { calls: 0, promptTokens: 0, completionTokens: 0, costUsd: 0 }
}

export function addUsageTotals(totals: AiUsageTotals, usage: AiUsage): AiUsageTotals {
  return {
    calls: totals.calls + 1,
    promptTokens: totals.promptTokens + usage.promptTokens,
    completionTokens: totals.completionTokens + usage.completionTokens,
    costUsd: totals.costUsd + usage.costUsd
  }
}

export function buildUsageReport(
  entries: Array<{ at: number; usage: AiUsage }>,
  model: string,
  now: Date
): AiUsageReport {
  const year = now.getFullYear()
  const month = now.getMonth()
  const date = now.getDate()
  let today = emptyUsageTotals()
  let monthTotals = emptyUsageTotals()

  for (const entry of entries) {
    const at = new Date(entry.at)
    if (at.getFullYear() !== year || at.getMonth() !== month) continue
    monthTotals = addUsageTotals(monthTotals, entry.usage)
    if (at.getDate() === date) today = addUsageTotals(today, entry.usage)
  }

  return { today, month: monthTotals, model, peakNow: isPeakTime(now) }
}
