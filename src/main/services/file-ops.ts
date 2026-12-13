import { copyFile, mkdir, rename as renamePath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { IPC } from '../../shared/ipc'
import { linkWouldBreak, rewriteReferences } from '../../shared/link-relocate'
import { isReservedRel } from '../../shared/reserved-paths'
import { isToolOutputFile } from '../../shared/tool-file-kind'
import { normalizeTarget } from '../../shared/wikilink'
import type {
  FileChangedEvent,
  FileContent,
  IndexUpdatedEvent,
  RelocateImpact,
  RelocateKind,
  RelocateResult
} from '../../shared/types'
import { broadcast } from '../lib/broadcast'
import {
  fileMtime,
  hashContent,
  isMarkdown,
  isSupportedFile,
  isViewableFile,
  listSupportedFiles,
  readTextFile,
  resolveInsideVault,
  writeTextFileAtomic
} from '../lib/fs-utils'
import { indexRemove, indexUpsert } from './indexer'
import { linkIndex, type LinkReference } from './link-index'
import { vaultWatcher } from './watcher'

function normalizeRel(rel: string): string {
  return rel.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')
}

function normalizeDirRel(rel: string): string {
  const normalized = normalizeRel(rel)
  if (!normalized) return ''
  const segments = normalized.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('目录路径不合法')
  }
  return normalized
}

async function isDirectory(absPath: string): Promise<boolean> {
  try {
    return (await stat(absPath)).isDirectory()
  } catch {
    return false
  }
}

async function ensureTargetFree(absPath: string): Promise<void> {
  try {
    await stat(absPath)
    throw new Error('目标位置已存在同名笔记')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
}

function assertNotReserved(rel: string): void {
  if (isReservedRel(rel)) throw new Error(`保留目录不可修改：${rel}`)
}

function archiveStamp(date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function pathExists(absPath: string): Promise<boolean> {
  try {
    await stat(absPath)
    return true
  } catch {
    return false
  }
}

/** 删除即移入库内 .archive，保留原相对路径；重名追加时间戳 */
async function moveToArchive(root: string, rel: string, abs: string): Promise<void> {
  const segments = rel.split('/')
  const parentDir = path.join(root, '.archive', ...segments.slice(0, -1))
  await mkdir(parentDir, { recursive: true })
  let target = path.join(root, '.archive', ...segments)
  if (await pathExists(target)) {
    const stamp = archiveStamp()
    const name = segments[segments.length - 1]
    const dot = name.lastIndexOf('.')
    const archived =
      dot > 0 ? `${name.slice(0, dot)}-${stamp}${name.slice(dot)}` : `${name}-${stamp}`
    target = path.join(parentDir, archived)
  }
  await renamePath(abs, target)
}

export async function createNote(
  root: string,
  rel: string,
  content: string
): Promise<FileContent> {
  const normalized = normalizeRel(rel)
  if (!normalized || !isSupportedFile(normalized)) {
    throw new Error('文件必须使用 .md 或 .html 扩展名')
  }
  assertNotReserved(normalized)
  const abs = resolveInsideVault(root, normalized)
  if (!(await isDirectory(path.dirname(abs)))) throw new Error('目标文件夹不存在')

  vaultWatcher.markWriting(normalized)
  try {
    await writeFile(abs, content, { encoding: 'utf8', flag: 'wx' })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名笔记已存在')
    throw err
  }
  vaultWatcher.noteSelfWrite(normalized, hashContent(content))
  indexUpsert(normalized, content)
  broadcast(IPC.evtIndexUpdated, { paths: [normalized] } satisfies IndexUpdatedEvent)
  broadcast(IPC.evtTreeChanged)

  return { rel: normalized, content, mtime: await fileMtime(abs) }
}

/** G1：工具产物写盘。只接受白名单扩展名，flag=wx 永不覆盖，不进全文索引 */
export async function createToolFile(
  root: string,
  rel: string,
  data: ArrayBuffer
): Promise<{ rel: string; mtime: number }> {
  const normalized = normalizeRel(rel)
  if (!normalized || !isToolOutputFile(normalized)) {
    throw new Error(`工具产物只允许写入 .csv / .pdf: ${rel}`)
  }
  assertNotReserved(normalized)
  const abs = resolveInsideVault(root, normalized)
  if (!(await isDirectory(path.dirname(abs)))) throw new Error('目标文件夹不存在')

  const bytes = new Uint8Array(data)
  vaultWatcher.markWriting(normalized)
  try {
    await writeFile(abs, bytes, { flag: 'wx' })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名产物已存在')
    throw err
  }
  vaultWatcher.noteSelfWrite(normalized, hashContent(Buffer.from(bytes).toString('base64')))
  broadcast(IPC.evtTreeChanged)
  return { rel: normalized, mtime: await fileMtime(abs) }
}

/** G7：把原文件【复制】到 .archive 并追加时间戳；不移动原文件，供覆盖型编辑前调用 */
export async function backupToArchive(root: string, rel: string): Promise<string | null> {
  const normalized = normalizeRel(rel)
  if (!normalized || isReservedRel(normalized)) return null
  const abs = resolveInsideVault(root, normalized)
  try {
    if (!(await stat(abs)).isFile()) return null
  } catch {
    return null
  }

  const segments = normalized.split('/')
  const stamp = archiveStamp()
  const name = segments[segments.length - 1]
  const dot = name.lastIndexOf('.')
  const archived = dot > 0
    ? `${name.slice(0, dot)}-${stamp}${name.slice(dot)}`
    : `${name}-${stamp}`
  const parentDir = path.join(root, '.archive', ...segments.slice(0, -1))
  await mkdir(parentDir, { recursive: true })
  await copyFile(abs, path.join(parentDir, archived))
  return [...segments.slice(0, -1), archived].length > 0
    ? `.archive/${[...segments.slice(0, -1), archived].join('/')}`
    : null
}

export async function makeDirectory(root: string, rel: string): Promise<void> {
  const normalized = normalizeDirRel(rel)
  if (!normalized) throw new Error('文件夹名不能为空')
  assertNotReserved(normalized)
  const abs = resolveInsideVault(root, normalized)
  try {
    await mkdir(abs)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名文件夹已存在')
    throw err
  }
  broadcast(IPC.evtTreeChanged)
}

export function relocateImpact(rel: string, kind: RelocateKind): RelocateImpact {
  const references = linkIndex.referencesTo(rel)
  if (kind === 'move') {
    return {
      affected: references.filter((ref) => normalizeTarget(ref.link.target).includes('/')).length
    }
  }
  return { affected: references.length }
}

export async function relocateFile(
  root: string,
  rel: string,
  nextRel: string,
  updateLinks: boolean
): Promise<RelocateResult> {
  const fromRel = normalizeRel(rel)
  const toRel = normalizeRel(nextRel)
  if (!fromRel || !toRel || !isViewableFile(fromRel) || !isViewableFile(toRel)) {
    throw new Error('只能移动或重命名笔记、HTML 页面或文档文件')
  }
  if (isMarkdown(fromRel) !== isMarkdown(toRel)) {
    throw new Error('不能通过移动或重命名改变文件类型')
  }
  assertNotReserved(fromRel)
  assertNotReserved(toRel)

  const fromAbs = resolveInsideVault(root, fromRel)
  const toAbs = resolveInsideVault(root, toRel)
  const sourceInfo = await stat(fromAbs)
  if (!sourceInfo.isFile()) throw new Error('只能移动或重命名笔记文件')
  if (!(await isDirectory(path.dirname(toAbs)))) throw new Error('目标文件夹不存在')
  if (fromAbs === toAbs) {
    return { rel: fromRel, affected: 0, updated: 0, mtime: sourceInfo.mtimeMs }
  }
  await ensureTargetFree(toAbs)

  // 只读文档不参与文本索引与引用改写，避免把二进制当文本读取
  const content = isSupportedFile(fromRel) ? await readTextFile(fromAbs) : ''
  const references = linkIndex.referencesTo(fromRel)
  const affectedReferences = references.filter((ref) => linkWouldBreak(ref.link.target, toRel))

  vaultWatcher.markWriting(fromRel)
  vaultWatcher.markWriting(toRel)
  await renamePath(fromAbs, toAbs)
  indexRemove(fromRel)
  indexUpsert(toRel, content)

  let updated = 0
  const changedPaths = new Set<string>([fromRel, toRel])
  if (updateLinks && affectedReferences.length > 0) {
    const bySource = new Map<string, LinkReference[]>()
    for (const ref of affectedReferences) {
      const group = bySource.get(ref.sourcePath)
      if (group) group.push(ref)
      else bySource.set(ref.sourcePath, [ref])
    }

    for (const [sourcePath, refs] of bySource) {
      const sourceRel = sourcePath === fromRel ? toRel : sourcePath
      const sourceAbs = resolveInsideVault(root, sourceRel)
      let sourceContent: string
      try {
        sourceContent = await readTextFile(sourceAbs)
      } catch {
        // 引用方在操作期间被删除时跳过，不阻断已完成的移动
        continue
      }
      const rewritten = rewriteReferences(
        sourceContent,
        refs.map((ref) => ref.link),
        toRel
      )
      if (rewritten.count === 0) continue

      vaultWatcher.markWriting(sourceRel)
      await writeTextFileAtomic(sourceAbs, rewritten.content)
      vaultWatcher.noteSelfWrite(sourceRel, hashContent(rewritten.content))
      indexUpsert(sourceRel, rewritten.content)
      changedPaths.add(sourceRel)
      updated += rewritten.count
      broadcast(IPC.evtFileChanged, { rel: sourceRel } satisfies FileChangedEvent)
    }
  }

  broadcast(IPC.evtIndexUpdated, { paths: [...changedPaths] } satisfies IndexUpdatedEvent)
  broadcast(IPC.evtTreeChanged)
  return { rel: toRel, affected: affectedReferences.length, updated, mtime: await fileMtime(toAbs) }
}

export async function trashEntry(root: string, rel: string): Promise<void> {
  const normalized = normalizeRel(rel)
  if (!normalized) throw new Error('不能删除知识库根目录')
  assertNotReserved(normalized)
  const abs = resolveInsideVault(root, normalized)
  const info = await stat(abs)

  let removedFiles: string[] = []
  if (info.isDirectory()) {
    removedFiles = await listSupportedFiles(root, normalized)
  } else if (info.isFile()) {
    // G4：文件树对所有 isViewableFile 都显示「移入 .archive」，删除断言必须与之一致
    if (!isViewableFile(normalized)) throw new Error('只能删除笔记、页面、文档或工具产物')
    removedFiles = [normalized]
  } else {
    throw new Error('无法删除该条目')
  }

  for (const file of removedFiles) vaultWatcher.markWriting(file)
  await moveToArchive(root, normalized, abs)
  for (const file of removedFiles) indexRemove(file)
  if (removedFiles.length > 0) {
    broadcast(IPC.evtIndexUpdated, { paths: removedFiles } satisfies IndexUpdatedEvent)
  }
  broadcast(IPC.evtTreeChanged)
}
