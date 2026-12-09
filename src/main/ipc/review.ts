import { stat } from 'node:fs/promises'
import path from 'node:path'
import { ipcMain } from 'electron'
import { isManagedFile } from '../../shared/app-files'
import { IPC } from '../../shared/ipc'
import type { DailyReviewCandidate } from '../../shared/types'
import { listMarkdownFiles } from '../lib/fs-utils'
import { linkIndex } from '../services/link-index'
import { vaultService } from '../services/vault-service'

const STAT_CONCURRENCY = 32

export function registerReviewIpc(): void {
  ipcMain.handle(IPC.reviewDailyCandidates, async (): Promise<DailyReviewCandidate[]> => {
    const root = vaultService.currentRoot
    if (!root) return []
    const vaultRoot: string = root

    const files = (await listMarkdownFiles(vaultRoot)).filter((rel) => !isManagedFile(rel))
    const result: DailyReviewCandidate[] = []
    let cursor = 0

    async function worker(): Promise<void> {
      while (cursor < files.length) {
        const rel = files[cursor++]
        try {
          const info = await stat(path.join(vaultRoot, rel))
          result.push({
            path: rel,
            title: path.basename(rel).replace(/\.md$/i, ''),
            mtime: info.mtimeMs,
            linkCount: linkIndex.linkCount(rel)
          })
        } catch {
          // 单个文件读取失败不影响整批候选
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(STAT_CONCURRENCY, files.length) }, () => worker())
    )
    return result
  })
}
