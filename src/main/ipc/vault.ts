import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { VaultInfo, VaultOpenResult } from '../../shared/types'
import { loadConfig, saveConfig } from '../lib/config'
import { rebuildIndexes } from '../services/indexer'
import { vaultService } from '../services/vault-service'
import { vaultWatcher } from '../services/watcher'

export function registerVaultIpc(): void {
  ipcMain.handle(IPC.vaultCurrent, (): VaultInfo | null => vaultService.currentInfo())

  ipcMain.handle(IPC.vaultOpen, async (event): Promise<VaultOpenResult | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory'],
      title: '选择知识库文件夹'
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const root = result.filePaths[0]
    if (result.canceled || !root) return null

    const info = await vaultService.open(root)
    const tree = await vaultService.scanTree()
    vaultWatcher.start(info.root)
    await rebuildIndexes(info.root)
    saveConfig({ ...loadConfig(), lastVault: info.root })
    return { info, tree }
  })

  ipcMain.handle(IPC.vaultTree, () => vaultService.scanTree())
}
