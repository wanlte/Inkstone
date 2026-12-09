import { ipcMain } from 'electron'
import { sanitizeFileStem } from '../../shared/file-name'
import { IPC } from '../../shared/ipc'
import { isReservedRel } from '../../shared/reserved-paths'
import type {
  FileContent,
  IndexUpdatedEvent,
  RelocateImpact,
  RelocateKind,
  RelocateResult,
  SaveResult
} from '../../shared/types'
import { broadcast } from '../lib/broadcast'
import {
  fileMtime,
  hashContent,
  isMarkdown,
  readTextFile,
  resolveInsideVault,
  writeTextFileAtomic
} from '../lib/fs-utils'
import {
  createNote,
  makeDirectory,
  relocateFile,
  relocateImpact,
  trashEntry
} from '../services/file-ops'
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

function assertNotReserved(rel: string): void {
  if (isReservedRel(rel)) throw new Error(`保留目录不可通过文件接口访问：${rel}`)
}

function parentDirOf(rel: string): string {
  return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
}

function joinRel(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name
}

export function registerFileIpc(): void {
  ipcMain.handle(IPC.fileRead, async (_event, rel: string): Promise<FileContent> => {
    assertMarkdown(rel)
    assertNotReserved(rel)
    const root = requireRoot()
    const abs = resolveInsideVault(root, rel)
    const content = await readTextFile(abs)
    return { rel, content, mtime: await fileMtime(abs) }
  })

  ipcMain.handle(
    IPC.fileWrite,
    async (_event, rel: string, content: string, baseMtime: number | null): Promise<SaveResult> => {
      assertMarkdown(rel)
      assertNotReserved(rel)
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

  ipcMain.handle(
    IPC.fileCreate,
    async (_event, rel: string, content: string): Promise<FileContent> =>
      createNote(requireRoot(), rel, content)
  )

  ipcMain.handle(IPC.fileMkdir, async (_event, rel: string): Promise<void> => {
    await makeDirectory(requireRoot(), rel)
  })

  ipcMain.handle(
    IPC.fileRename,
    async (
      _event,
      rel: string,
      newName: string,
      updateLinks: boolean
    ): Promise<RelocateResult> => {
      assertMarkdown(rel)
      assertNotReserved(rel)
      const stem = sanitizeFileStem(newName, '')
      if (!stem) throw new Error('文件名不能为空')
      const nextRel = joinRel(parentDirOf(rel), `${stem}.md`)
      return relocateFile(requireRoot(), rel, nextRel, updateLinks)
    }
  )

  ipcMain.handle(
    IPC.fileMove,
    async (
      _event,
      rel: string,
      targetDir: string,
      updateLinks: boolean
    ): Promise<RelocateResult> => {
      assertMarkdown(rel)
      assertNotReserved(rel)
      const dir = targetDir.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')
      const base = rel.slice(rel.lastIndexOf('/') + 1)
      return relocateFile(requireRoot(), rel, joinRel(dir, base), updateLinks)
    }
  )

  ipcMain.handle(IPC.fileTrash, async (_event, rel: string): Promise<void> => {
    await trashEntry(requireRoot(), rel)
  })

  ipcMain.handle(
    IPC.fileRelocateImpact,
    async (_event, rel: string, kind: RelocateKind): Promise<RelocateImpact> => {
      if (kind !== 'rename' && kind !== 'move') throw new Error('未知的移动类型')
      return relocateImpact(rel, kind)
    }
  )
}
