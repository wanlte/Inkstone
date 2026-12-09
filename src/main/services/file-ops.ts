import { mkdir, rename as renamePath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { IPC } from '../../shared/ipc'
import { linkWouldBreak, rewriteReferences } from '../../shared/link-relocate'
import { isReservedRel } from '../../shared/reserved-paths'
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
  listMarkdownFiles,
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
    const archived = name.toLowerCase().endsWith('.md')
      ? `${name.slice(0, -3)}-${stamp}.md`
      : `${name}-${stamp}`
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
  if (!normalized || !isMarkdown(normalized)) throw new Error('笔记必须使用 .md 扩展名')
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
  if (!fromRel || !toRel || !isMarkdown(fromRel) || !isMarkdown(toRel)) {
    throw new Error('只能移动或重命名 .md 笔记')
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

  const content = await readTextFile(fromAbs)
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
    removedFiles = await listMarkdownFiles(root, normalized)
  } else if (info.isFile()) {
    if (!isMarkdown(normalized)) throw new Error('只能删除 .md 笔记或文件夹')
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
