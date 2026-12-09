import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildUsageReport, computeUsage } from '../../shared/ai-usage'
import type { AiUsage, AiUsageKind, AiUsageReport } from '../../shared/types'

interface UsageEntry {
  at: number
  model: string
  kind: AiUsageKind
  usage: AiUsage
}

interface LedgerFile {
  version: 1
  entries: UsageEntry[]
}

const MAX_ENTRIES = 5000
const LEDGER_NAME = 'usage-ledger.json'

let userDataDir: string | null = null
let cache: UsageEntry[] | null = null

export function initUsageService(dir: string): void {
  userDataDir = dir
  cache = null
}

function ledgerPath(): string | null {
  return userDataDir ? path.join(userDataDir, LEDGER_NAME) : null
}

function isUsage(value: unknown): value is AiUsage {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.promptTokens === 'number' &&
    typeof record.completionTokens === 'number' &&
    typeof record.cacheHitTokens === 'number' &&
    typeof record.cacheMissTokens === 'number' &&
    typeof record.costUsd === 'number'
  )
}

function loadEntries(): UsageEntry[] {
  if (cache) return cache
  const file = ledgerPath()
  if (!file) {
    cache = []
    return cache
  }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<LedgerFile>
    const list = Array.isArray(parsed.entries) ? parsed.entries : []
    cache = list.filter(
      (entry): entry is UsageEntry =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof entry.at === 'number' &&
        typeof entry.model === 'string' &&
        typeof entry.kind === 'string' &&
        isUsage(entry.usage)
    )
  } catch {
    cache = []
  }
  return cache
}

function persist(entries: UsageEntry[]): void {
  const file = ledgerPath()
  if (!file) return
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ version: 1, entries } satisfies LedgerFile), 'utf8')
  } catch {
    // 账本只用于展示，写入失败不影响 AI 调用
  }
}

export function recordAiUsage(
  kind: AiUsageKind,
  model: string,
  usage: AiUsage,
  at = new Date()
): AiUsage {
  const entries = loadEntries()
  entries.push({ at: at.getTime(), model, kind, usage })
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES)
  persist(entries)
  return usage
}

export function recordRawUsage(
  kind: AiUsageKind,
  model: string,
  rawUsage: unknown,
  at = new Date()
): AiUsage | null {
  const usage = computeUsage(model, rawUsage, at)
  return usage ? recordAiUsage(kind, model, usage, at) : null
}

export function getUsageReport(model: string, now = new Date()): AiUsageReport {
  const entries = loadEntries().map((entry) => ({ at: entry.at, usage: entry.usage }))
  return buildUsageReport(entries, model, now)
}
