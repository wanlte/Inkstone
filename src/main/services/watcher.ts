import { EventEmitter } from 'node:events'
import path from 'node:path'
import { watch, type FSWatcher } from 'chokidar'
import { isReservedRel } from '../../shared/reserved-paths'
import {
  hashContent,
  isSupportedFile,
  isViewableFile,
  readTextFile,
  toRelPath
} from '../lib/fs-utils'

const ECHO_WINDOW_MS = 1500

class VaultWatcher extends EventEmitter {
  private watcher: FSWatcher | null = null
  private knownHash = new Map<string, string>()
  private pendingWrites = new Map<string, number>()
  private root: string | null = null

  start(root: string): void {
    this.stop()
    this.root = root
    this.watcher = watch(root, {
      ignored: (watchedPath: string) => {
        const base = path.basename(watchedPath)
        if (base.startsWith('.') || base === 'node_modules') return true
        return isReservedRel(toRelPath(root, watchedPath))
      },
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 20 }
    })
    this.watcher
      .on('add', (abs) => this.handleStructural(abs, 'add'))
      .on('unlink', (abs) => this.handleStructural(abs, 'unlink'))
      .on('addDir', (abs) => this.handleDir(abs))
      .on('unlinkDir', (abs) => this.handleDir(abs))
      .on('change', (abs) => void this.handleChange(abs))
  }

  stop(): void {
    void this.watcher?.close()
    this.watcher = null
    this.knownHash.clear()
    this.pendingWrites.clear()
    this.root = null
  }

  markWriting(rel: string): void {
    this.pendingWrites.set(rel, Date.now() + ECHO_WINDOW_MS)
  }

  noteSelfWrite(rel: string, hash: string): void {
    this.knownHash.set(rel, hash)
  }

  private isEcho(rel: string): boolean {
    const until = this.pendingWrites.get(rel)
    if (until === undefined) return false
    if (Date.now() < until) return true
    this.pendingWrites.delete(rel)
    return false
  }

  private relOf(absPath: string): string | null {
    if (!this.root) return null
    return toRelPath(this.root, absPath)
  }

  private handleStructural(absPath: string, kind: 'add' | 'unlink'): void {
    if (!isViewableFile(absPath)) return
    const rel = this.relOf(absPath)
    if (!rel || this.isEcho(rel)) return
    if (kind === 'unlink') {
      this.knownHash.delete(rel)
      this.emit('file-changed', { rel })
    } else {
      this.emit('file-added', { rel })
    }
    this.emit('tree-changed')
  }

  private handleDir(absPath: string): void {
    if (!this.root) return
    const base = path.basename(absPath)
    if (base.startsWith('.') || base === 'node_modules') return
    if (isReservedRel(toRelPath(this.root, absPath))) return
    this.emit('tree-changed')
  }

  private async handleChange(absPath: string): Promise<void> {
    if (!isSupportedFile(absPath)) return
    const rel = this.relOf(absPath)
    if (!rel || this.isEcho(rel)) return
    try {
      const content = await readTextFile(absPath)
      const hash = hashContent(content)
      if (this.knownHash.get(rel) === hash) return
      this.knownHash.set(rel, hash)
      this.emit('file-changed', { rel, content })
    } catch {
      // 文件可能在事件与读取之间消失，忽略即可
    }
  }
}

export const vaultWatcher = new VaultWatcher()
