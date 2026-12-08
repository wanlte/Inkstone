import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { FileContent, IndexUpdatedEvent, SaveResult } from '../../shared/types'
import { broadcast } from '../lib/broadcast'
import {
  fileMtime,
  hashContent,
  isMarkdown,
  readTextFile,
  resolveInsideVault,
  writeTextFileAtomic
} from '../lib/fs-utils'
import { indexUpsert } from '../services/indexer'
import { vaultService } from '../services/vault-service'
import { vaultWatcher } from '../services/watcher'

function requireRoot(): string {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  return root
}

function assertMarkdown(rel: string): void {
  if (!isMarkdown(rel)) throw new Error(`只允许访问 .md 文件: ${rel}`)
}

export function registerFileIpc(): void {
  ipcMain.handle(IPC.fileRead, async (_event, rel: string): Promise<FileContent> => {
    assertMarkdown(rel)
    const root = requireRoot()
    const abs = resolveInsideVault(root, rel)
    const content = await readTextFile(abs)
    return { rel, content, mtime: await fileMtime(abs) }
  })

  ipcMain.handle(
    IPC.fileWrite,
    async (_event, rel: string, content: string, baseMtime: number | null): Promise<SaveResult> => {
      assertMarkdown(rel)
      const root = requireRoot()
      const abs = resolveInsideVault(root, rel)

      if (baseMtime !== null) {
        try {
          const currentMtime = await fileMtime(abs)
          if (Math.abs(currentMtime - baseMtime) > 0.5) return { status: 'conflict' }
        } catch {
          // 文件已不存在：按新建处理，直接写入
        }
      }

      vaultWatcher.markWriting(rel)
      await writeTextFileAtomic(abs, content)
      vaultWatcher.noteSelfWrite(rel, hashContent(content))

      indexUpsert(rel, content)
      broadcast(IPC.evtIndexUpdated, { paths: [rel] } satisfies IndexUpdatedEvent)

      return { status: 'ok', mtime: await fileMtime(abs) }
    }
  )
}
