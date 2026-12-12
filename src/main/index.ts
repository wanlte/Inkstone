import { statSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import { IPC } from '../shared/ipc'
import type { FileChangedEvent, IndexUpdatedEvent } from '../shared/types'
import { registerIpcHandlers } from './ipc'
import { broadcast } from './lib/broadcast'
import { ensureConfigFile, loadConfig } from './lib/config'
import { isMarkdownFile, readTextFile } from './lib/fs-utils'
import { rememberVault } from './lib/vault-history'
import { initChatSessionService } from './services/chat-session-service'
import { indexRemove, indexUpsert, rebuildIndexes } from './services/indexer'
import { initUsageService } from './services/usage-service'
import { vaultService } from './services/vault-service'
import { vaultWatcher } from './services/watcher'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: '本地知识库',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function forwardWatcherEvents(): void {
  vaultWatcher.on('tree-changed', () => {
    broadcast(IPC.evtTreeChanged)
  })

  vaultWatcher.on('file-added', (payload: { rel: string }) => {
    void handleFileAdded(payload.rel)
  })

  vaultWatcher.on('file-changed', (payload: { rel: string; content?: string }) => {
    if (payload.content !== undefined) {
      indexUpsert(payload.rel, payload.content)
    } else {
      indexRemove(payload.rel)
    }
    broadcast(IPC.evtIndexUpdated, { paths: [payload.rel] } satisfies IndexUpdatedEvent)
    broadcast(IPC.evtFileChanged, { rel: payload.rel } satisfies FileChangedEvent)
  })
}

async function handleFileAdded(rel: string): Promise<void> {
  const root = vaultService.currentRoot
  if (!root || !isMarkdownFile(rel)) return
  try {
    indexUpsert(rel, await readTextFile(path.join(root, rel)))
  } catch {
    // 文件可能在事件处理前被删除
  }
  broadcast(IPC.evtIndexUpdated, { paths: [rel] } satisfies IndexUpdatedEvent)
}

async function openLastVault(): Promise<void> {
  const { lastVault } = loadConfig()
  if (!lastVault) return
  try {
    if (!statSync(lastVault).isDirectory()) return
  } catch {
    return
  }
  await vaultService.open(lastVault)
  vaultWatcher.start(lastVault)
  await rebuildIndexes(lastVault)
  rememberVault(lastVault)
}

const isDev = process.env['ELECTRON_RENDERER_URL'] !== undefined
// 开发模式下跳过单实例锁，避免 electron-vite 重启主进程时互相干扰
if (isDev || app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })

  void app.whenReady().then(async () => {
    ensureConfigFile()
    initUsageService(app.getPath('userData'))
    initChatSessionService(app.getPath('userData'))
    registerIpcHandlers()
    forwardWatcherEvents()
    await openLastVault()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    vaultWatcher.stop()
    if (process.platform !== 'darwin') app.quit()
  })
} else {
  app.quit()
}
