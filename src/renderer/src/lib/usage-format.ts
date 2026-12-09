import type { AiUsage, AiUsageTotals } from '@shared/types'

export function formatTokens(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('zh-CN')
}

export function formatUsd(value: number): string {
  const amount = Math.max(0, value)
  if (amount === 0) return '$0'
  if (amount < 0.000001) return `$${amount.toExponential(2)}`
  if (amount < 0.01) return `$${amount.toFixed(6)}`
  return `$${amount.toFixed(4)}`
}

export function usageText(usage: AiUsage): string {
  const cache =
    usage.cacheHitTokens > 0 ? ` · 缓存命中 ${formatTokens(usage.cacheHitTokens)}` : ''
  return `输入 ${formatTokens(usage.promptTokens)} · 输出 ${formatTokens(usage.completionTokens)}${cache} · 约 ${formatUsd(usage.costUsd)}`
}

export function totalsText(totals: AiUsageTotals): string {
  const tokens = totals.promptTokens + totals.completionTokens
  return `${totals.calls} 次 · ${formatTokens(tokens)} tokens · 约 ${formatUsd(totals.costUsd)}`
}
