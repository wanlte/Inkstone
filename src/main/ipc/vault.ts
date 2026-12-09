import { statSync } from 'node:fs'
import path from 'node:path'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { VaultCreateRequest, VaultInfo, VaultMeta, VaultOpenResult } from '../../shared/types'
import {
  listRecentVaults,
  readVaultSession,
  rememberVault,
  sanitizeVaultSession,
  writeVaultSession
} from '../lib/vault-history'
import { rebuildIndexes } from '../services/indexer'
import { createVaultDir, writeVaultMeta } from '../services/vault-meta-service'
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

  ipcMain.handle(IPC.vaultCreate, (_event, request: VaultCreateRequest): string => {
    if (!request || typeof request.dir !== 'string' || !request.dir.trim()) {
      throw new Error('请填写知识库存放路径')
    }
    if (!request.meta || typeof request.meta.name !== 'string' || !request.meta.name.trim()) {
      throw new Error('请填写知识库名称')
    }
    return createVaultDir(request.dir.trim(), {
      name: request.meta.name,
      remark: typeof request.meta.remark === 'string' ? request.meta.remark : '',
      intro: typeof request.meta.intro === 'string' ? request.meta.intro : ''
    })
  })

  ipcMain.handle(IPC.vaultPickDir, async (event): Promise<string | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
      title: '选择知识库存放位置'
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const dir = result.filePaths[0]
    return result.canceled || !dir ? null : dir
  })

  ipcMain.handle(IPC.vaultUpdateMeta, (_event, meta: VaultMeta): VaultInfo => {
    const root = vaultService.currentRoot
    if (!root) throw new Error('尚未打开知识库文件夹')
    if (!meta || typeof meta.name !== 'string' || !meta.name.trim()) {
      throw new Error('请填写知识库名称')
    }
    writeVaultMeta(root, {
      name: meta.name,
      remark: typeof meta.remark === 'string' ? meta.remark : '',
      intro: typeof meta.intro === 'string' ? meta.intro : ''
    })
    return vaultService.currentInfo() as VaultInfo
  })
}
