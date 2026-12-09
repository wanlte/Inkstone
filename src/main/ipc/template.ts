import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { TemplateInfo } from '../../shared/types'
import { listTemplates } from '../services/template-service'
import { vaultService } from '../services/vault-service'

export function registerTemplateIpc(): void {
  ipcMain.handle(IPC.templateList, async (): Promise<TemplateInfo[]> => {
    const root = vaultService.currentRoot
    return root ? listTemplates(root) : []
  })
}
