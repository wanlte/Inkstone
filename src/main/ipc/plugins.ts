import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type {
  PluginDraftRequest,
  PluginDraftResult,
  PluginSummary,
  PluginTestRequest,
  PluginTestResult
} from '../../shared/types'
import { broadcast } from '../lib/broadcast'
import { requireAiConfig } from './ai'
import { appendEvent } from '../services/event-service'
import { draftPlugin, testRunPlugin } from '../services/plugin-ai-service'
import { pluginService } from '../services/plugin-service'
import { vaultService } from '../services/vault-service'

function requireRoot(): string {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  return root
}

function assertSlug(slug: unknown): string {
  if (typeof slug !== 'string' || !slug.trim()) throw new Error('参数非法')
  return slug.trim()
}

export function registerPluginsIpc(): void {
  ipcMain.handle(IPC.pluginsList, () => pluginService.list(requireRoot()))

  ipcMain.handle(IPC.pluginsRead, (_event, slug: unknown) =>
    pluginService.getDetail(requireRoot(), assertSlug(slug))
  )

  ipcMain.handle(IPC.pluginsToggle, async (_event, slug: unknown, enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new Error('参数非法')
    await pluginService.toggle(requireRoot(), assertSlug(slug), enabled)
    broadcast(IPC.evtPluginsChanged)
  })

  ipcMain.handle(
    IPC.pluginsCreate,
    async (_event, markdown: unknown): Promise<PluginSummary> => {
      if (typeof markdown !== 'string') throw new Error('参数非法')
      const summary = await pluginService.create(requireRoot(), markdown)
      broadcast(IPC.evtPluginsChanged)
      return summary
    }
  )

  ipcMain.handle(IPC.pluginsUninstall, async (_event, slug: unknown) => {
    await pluginService.uninstall(requireRoot(), assertSlug(slug))
    broadcast(IPC.evtPluginsChanged)
  })

  ipcMain.handle(
    IPC.pluginsDraft,
    (_event, request: PluginDraftRequest): Promise<PluginDraftResult> => {
      if (
        !request ||
        typeof request.name !== 'string' ||
        !request.name.trim() ||
        typeof request.scene !== 'string' ||
        typeof request.inputFields !== 'string' ||
        typeof request.expectedOutput !== 'string' ||
        !request.expectedOutput.trim() ||
        typeof request.triggers !== 'string'
      ) {
        throw new Error('参数非法')
      }
      return draftPlugin(requireAiConfig(), request)
    }
  )

  ipcMain.handle(
    IPC.pluginsTestRun,
    async (_event, request: PluginTestRequest): Promise<PluginTestResult> => {
      if (
        !request ||
        typeof request.slug !== 'string' ||
        !request.slug.trim() ||
        typeof request.input !== 'string' ||
        !request.input.trim()
      ) {
        throw new Error('参数非法')
      }
      const root = requireRoot()
      const result = await testRunPlugin(requireAiConfig(), request)
      void appendEvent(root, {
        at: new Date().toISOString(),
        type: 'plugin',
        plugin: request.slug.trim(),
        input: request.input,
        output: result.reply,
        sources: result.sources,
        ...(result.usage ? { usage: result.usage } : {})
      })
      return result
    }
  )
}
