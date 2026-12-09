import { appendFile, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { VaultEvent } from '../../shared/vault-events'
import { normalizeEvent, parseEventLine, serializeEvent } from '../../shared/vault-events'
import type { EventQueryOptions } from '../../shared/types'

export const EVENTS_REL = '.kb/events.jsonl'

export function eventsPath(root: string): string {
  return path.join(root, '.kb', 'events.jsonl')
}

/** 追加一条事件；任何失败都静默返回 false，不影响主流程 */
export async function appendEvent(root: string, event: VaultEvent): Promise<boolean> {
  try {
    await mkdir(path.join(root, '.kb'), { recursive: true })
    await appendFile(eventsPath(root), `${serializeEvent(normalizeEvent(event))}\n`, 'utf8')
    return true
  } catch (err) {
    console.error('写入事件日志失败', err)
    return false
  }
}

/** 读取事件（新的在前），支持按来源笔记过滤 */
export async function queryEvents(
  root: string,
  options: EventQueryOptions = {}
): Promise<VaultEvent[]> {
  let text = ''
  try {
    text = await readFile(eventsPath(root), 'utf8')
  } catch {
    return []
  }
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 1000)
  const source = options.source?.trim()
  const events: VaultEvent[] = []
  const lines = text.split('\n')
  for (let index = lines.length - 1; index >= 0 && events.length < limit; index -= 1) {
    const event = parseEventLine(lines[index])
    if (!event) continue
    if (source && !event.sources.includes(source)) continue
    events.push(event)
  }
  return events
}
