import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { ipcMain } from 'electron'
import { isDocumentFile, isViewableFile } from '../../shared/file-kind'
import { sanitizeFileStem } from '../../shared/file-name'
import { IPC } from '../../shared/ipc'
import { isReservedRel } from '../../shared/reserved-paths'
import { isToolInputFile } from '../../shared/tool-file-kind'
import type {
  BinaryFileContent,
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
  isSupportedFile,
  readTextFile,
  resolveInsideVault,
  writeTextFileAtomic
} from '../lib/fs-utils'
import {
  backupToArchive,
  createNote,
  createToolFile,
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

function assertSupported(rel: string): void {
  if (!isSupportedFile(rel)) throw new Error(`只允许访问 .md / .html 文件: ${rel}`)
}

/** 只读文档上限：80MB，避免异常大文件阻塞 IPC 与渲染进程 */
const MAX_DOCUMENT_BYTES = 80 * 1024 * 1024

function assertDocument(rel: string): void {
  if (!isDocumentFile(rel)) throw new Error(`不是可预览的文档: ${rel}`)
}

/** 重命名/移动允许所有可见文件（含只读文档），写入仍只限可编辑文本 */
function assertViewable(rel: string): void {
  if (!isViewableFile(rel)) throw new Error(`不支持该文件: ${rel}`)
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
    assertSupported(rel)
    assertNotReserved(rel)
    const root = requireRoot()
    const abs = resolveInsideVault(root, rel)
    const content = await readTextFile(abs)
    return { rel, content, mtime: await fileMtime(abs) }
  })

  ipcMain.handle(
    IPC.fileReadBinary,
    async (_event, rel: string): Promise<BinaryFileContent> => {
      assertDocument(rel)
      assertNotReserved(rel)
      const root = requireRoot()
      const abs = resolveInsideVault(root, rel)
      const buf = await readFile(abs)
      if (buf.byteLength > MAX_DOCUMENT_BYTES) {
        throw new Error(`文档超过 ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)}MB，无法在应用内预览`)
      }
      // 复制为独立 ArrayBuffer，避免 Node Buffer 池化内存被复用
      const data = new Uint8Array(buf.byteLength)
      data.set(buf)
      return { rel, data: data.buffer, mtime: await fileMtime(abs), size: buf.byteLength }
    }
  )

  ipcMain.handle(
    IPC.fileCreateBinary,
    async (_event, rel: string, data: ArrayBuffer): Promise<{ rel: string; mtime: number }> => {
      if (!(data instanceof ArrayBuffer)) throw new Error('产物数据必须是 ArrayBuffer')
      return createToolFile(requireRoot(), rel, data)
    }
  )

  ipcMain.handle(
    IPC.fileReadAny,
    async (_event, rel: string): Promise<BinaryFileContent> => {
      if (!isToolInputFile(rel) && !isDocumentFile(rel)) {
        throw new Error(`不支持工具读取该文件: ${rel}`)
      }
      assertNotReserved(rel)
      const root = requireRoot()
      const abs = resolveInsideVault(root, rel)
      const buf = await readFile(abs)
      if (buf.byteLength > MAX_DOCUMENT_BYTES) {
        throw new Error(`文件超过 ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)}MB，无法读取`)
      }
      const data = new Uint8Array(buf.byteLength)
      data.set(buf)
      return { rel, data: data.buffer, mtime: await fileMtime(abs), size: buf.byteLength }
    }
  )

  ipcMain.handle(IPC.fileBackup, async (_event, rel: string): Promise<string | null> =>
    backupToArchive(requireRoot(), rel)
  )

  // 覆盖式改写需要写入中文，pdf-lib 必须嵌入 TTF 字体；从系统读取，避免打包 10MB 字库
  ipcMain.handle(IPC.fileSystemFont, async (): Promise<ArrayBuffer | null> => {
    const candidates =
      process.platform === 'win32'
        ? ['C:\\Windows\\Fonts\\simhei.ttf', 'C:\\Windows\\Fonts\\simsun.ttc']
        : process.platform === 'darwin'
          ? ['/System/Library/Fonts/PingFang.ttc', '/System/Library/Fonts/STHeiti Medium.ttc']
          : ['/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc']
    for (const fontPath of candidates) {
      try {
        if (!existsSync(fontPath)) continue
        const buf = await readFile(fontPath)
        const out = new Uint8Array(buf.byteLength)
        out.set(buf)
        return out.buffer
      } catch {
        // 尝试下一个候选
      }
    }
    return null
  })

  ipcMain.handle(
    IPC.fileWriteBinary,
    async (_event, rel: string, data: ArrayBuffer, baseMtime: number | null): Promise<SaveResult> => {
      assertDocument(rel)
      assertNotReserved(rel)
      const buffer = Buffer.from(data)
      if (buffer.byteLength > MAX_DOCUMENT_BYTES) {
        throw new Error(`文档超过 ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)}MB，无法写入`)
      }
      const root = requireRoot()
      const abs = resolveInsideVault(root, rel)

      if (baseMtime !== null) {
        try {
          const currentMtime = await fileMtime(abs)
          if (Math.abs(currentMtime - baseMtime) > 0.5) return { status: 'conflict' }
        } catch {
          // 文件已不存在：按新建处理
        }
      }

      vaultWatcher.markWriting(rel)
      await writeFile(abs, buffer)
      // 二进制内容不进全文索引；用内容 hash 抑制 watcher 自写回声
      vaultWatcher.noteSelfWrite(rel, hashContent(buffer.toString('base64')))
      broadcast(IPC.evtTreeChanged)

      return { status: 'ok', mtime: await fileMtime(abs) }
    }
  )

  ipcMain.handle(
    IPC.fileWrite,
    async (_event, rel: string, content: string, baseMtime: number | null): Promise<SaveResult> => {
      assertSupported(rel)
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
      assertViewable(rel)
      assertNotReserved(rel)
      const stem = sanitizeFileStem(newName, '')
      if (!stem) throw new Error('文件名不能为空')
      const ext = rel.slice(rel.lastIndexOf('.'))
      const nextRel = joinRel(parentDirOf(rel), `${stem}${ext}`)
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
      assertViewable(rel)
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
