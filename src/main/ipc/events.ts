import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { EventAppendRequest, EventQueryOptions } from '../../shared/types'
import { appendEvent, queryEvents } from '../services/event-service'
import { vaultService } from '../services/vault-service'

function requireRoot(): string {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  return root
}

export function registerEventsIpc(): void {
  ipcMain.handle(IPC.eventsAppend, async (_event, request: EventAppendRequest): Promise<boolean> => {
    if (
      !request ||
      (request.type !== 'import' && request.type !== 'reuse') ||
      typeof request.input !== 'string' ||
      typeof request.output !== 'string' ||
      !Array.isArray(request.sources)
    ) {
      throw new Error('参数非法')
    }
    return appendEvent(requireRoot(), {
      at: new Date().toISOString(),
      type: request.type,
      input: request.input,
      output: request.output,
      sources: request.sources.filter((source) => typeof source === 'string')
    })
  })

  ipcMain.handle(IPC.eventsQuery, (_event, options: EventQueryOptions | undefined) => {
    const safe = options && typeof options === 'object' ? options : {}
    return queryEvents(requireRoot(), {
      limit: typeof safe.limit === 'number' ? safe.limit : undefined,
      source: typeof safe.source === 'string' ? safe.source : undefined
    })
  })
}
