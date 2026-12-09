import { statSync } from 'node:fs'
import path from 'node:path'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { VaultOpenResult } from '../../shared/types'
import {
  listRecentVaults,
  readVaultSession,
  rememberVault,
  sanitizeVaultSession,
  writeVaultSession
} from '../lib/vault-history'
import { rebuildIndexes } from '../services/indexer'
import { vaultService } from '../services/vault-service'
import { vaultWatcher } from '../services/watcher'

function isDirectory(root: string): boolean {
  try {
    return statSync(root).isDirectory()
  } catch {
    return false
  }
}

async function activateVault(root: string): Promise<VaultOpenResult> {
  const info = await vaultService.open(root)
  const tree = await vaultService.scanTree()
  vaultWatcher.start(info.root)
  await rebuildIndexes(info.root)
  rememberVault(info.root)
  return { info, tree }
}

export function registerVaultIpc(): void {
  ipcMain.handle(IPC.vaultCurrent, () => vaultService.currentInfo())

  ipcMain.handle(IPC.vaultOpen, async (event): Promise<VaultOpenResult | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory'],
      title: '选择知识库文件夹'
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const root = result.filePaths[0]
    if (result.canceled || !root) return null
    return activateVault(root)
  })

  ipcMain.handle(IPC.vaultOpenPath, async (_event, root: unknown): Promise<VaultOpenResult | null> => {
    if (typeof root !== 'string' || !root.trim() || !isDirectory(root)) return null
    return activateVault(path.resolve(root))
  })

  ipcMain.handle(IPC.vaultRecent, () => listRecentVaults())

  ipcMain.handle(IPC.vaultSessionGet, (_event, root: unknown) => {
    if (typeof root !== 'string') return null
    return readVaultSession(path.resolve(root))
  })

  ipcMain.handle(IPC.vaultSessionSave, (_event, root: unknown, session: unknown) => {
    if (typeof root !== 'string') return
    const current = vaultService.currentRoot
    if (!current || current !== path.resolve(root)) return
    const safe = sanitizeVaultSession(session)
    if (safe) writeVaultSession(current, safe)
  })

  ipcMain.handle(IPC.vaultTree, () => vaultService.scanTree())
}
