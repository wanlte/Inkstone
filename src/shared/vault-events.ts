import type { AiUsage } from './types'

export type VaultEventType = 'chat' | 'retrieve' | 'plugin' | 'import' | 'reuse'

export interface VaultEvent {
  at: string
  type: VaultEventType
  plugin?: string
  input: string
  output: string
  sources: string[]
  usage?: AiUsage
}

export const EVENT_INPUT_LIMIT = 2000
export const EVENT_OUTPUT_LIMIT = 8000

const EVENT_TYPES: readonly VaultEventType[] = ['chat', 'retrieve', 'plugin', 'import', 'reuse']

function truncate(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, limit) : text
}

export function normalizeEvent(event: VaultEvent): VaultEvent {
  const sources = [...new Set(event.sources.map((source) => source.trim()).filter(Boolean))]
  const normalized: VaultEvent = {
    at: event.at,
    type: event.type,
    input: truncate(event.input ?? '', EVENT_INPUT_LIMIT),
    output: truncate(event.output ?? '', EVENT_OUTPUT_LIMIT),
    sources
  }
  if (event.plugin) normalized.plugin = event.plugin
  if (event.usage) normalized.usage = event.usage
  return normalized
}

export function serializeEvent(event: VaultEvent): string {
  return JSON.stringify(normalizeEvent(event))
}

export function parseEventLine(line: string): VaultEvent | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  let data: unknown
  try {
    data = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null

  const record = data as Record<string, unknown>
  if (typeof record.at !== 'string' || !record.at) return null
  if (typeof record.type !== 'string' || !EVENT_TYPES.includes(record.type as VaultEventType)) {
    return null
  }
  if (typeof record.input !== 'string' || typeof record.output !== 'string') return null
  if (!Array.isArray(record.sources) || record.sources.some((item) => typeof item !== 'string')) {
    return null
  }

  const event: VaultEvent = {
    at: record.at,
    type: record.type as VaultEventType,
    input: record.input,
    output: record.output,
    sources: record.sources as string[]
  }
  if (typeof record.plugin === 'string' && record.plugin) event.plugin = record.plugin
  if (record.usage && typeof record.usage === 'object') event.usage = record.usage as AiUsage
  return normalizeEvent(event)
}

export function filterEventsBySource(events: readonly VaultEvent[], rel: string): VaultEvent[] {
  return events.filter((event) => event.sources.includes(rel))
}
