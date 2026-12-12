import path from 'node:path'
import { isManagedFile } from '../../shared/app-files'
import { isMarkdownFile } from '../../shared/file-kind'
import { listMarkdownFiles, readTextFile } from '../lib/fs-utils'
import { linkIndex } from './link-index'
import { searchIndex } from './search-index'

const READ_CONCURRENCY = 32

export function indexUpsert(rel: string, content: string): void {
  // 双链/搜索索引只收录 .md 笔记；html 页面不进索引
  if (!isMarkdownFile(rel)) return
  if (isManagedFile(rel)) {
    indexRemove(rel)
    return
  }
  linkIndex.upsert(rel, content)
  searchIndex.upsert(rel, content)
}

export function indexRemove(rel: string): void {
  linkIndex.remove(rel)
  searchIndex.remove(rel)
}

export async function rebuildIndexes(root: string): Promise<void> {
  linkIndex.reset()
  searchIndex.reset()

  const files = (await listMarkdownFiles(root)).filter((rel) => !isManagedFile(rel))
  const entries: Array<{ rel: string; content: string }> = []
  let cursor = 0

  async function worker(): Promise<void> {
    while (cursor < files.length) {
      const rel = files[cursor++]
      try {
        entries.push({ rel, content: await readTextFile(path.join(root, rel)) })
      } catch {
        // 单个文件读取失败不影响整体索引
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, files.length) }, () => worker()))
  linkIndex.build(entries)
  for (const entry of entries) searchIndex.upsert(entry.rel, entry.content)
}
