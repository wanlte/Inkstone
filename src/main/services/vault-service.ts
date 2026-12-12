import type { Dirent } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { isReservedRel } from '../../shared/reserved-paths'
import type { TreeNode, VaultInfo } from '../../shared/types'
import { isViewableFile, toRelPath } from '../lib/fs-utils'
import { readVaultMeta } from './vault-meta-service'

const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' })

class VaultService {
  private root: string | null = null

  get currentRoot(): string | null {
    return this.root
  }

  currentInfo(): VaultInfo | null {
    if (!this.root) return null
    return { root: this.root, name: readVaultMeta(this.root).name }
  }

  async open(root: string): Promise<VaultInfo> {
    this.root = path.resolve(root)
    return this.currentInfo() as VaultInfo
  }

  async scanTree(): Promise<TreeNode[]> {
    if (!this.root) return []
    return scanDir(this.root, this.root)
  }
}

async function scanDir(dir: string, root: string): Promise<TreeNode[]> {
  let entries: Dirent[]
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const dirs: TreeNode[] = []
  const files: TreeNode[] = []
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (isReservedRel(toRelPath(root, abs))) continue
      const children = await scanDir(abs, root)
      dirs.push({ type: 'dir', name: entry.name, path: toRelPath(root, abs), children })
    } else if (entry.isFile() && isViewableFile(entry.name)) {
      files.push({ type: 'file', name: entry.name, path: toRelPath(root, abs) })
    }
  }

  dirs.sort((a, b) => collator.compare(a.name, b.name))
  files.sort((a, b) => collator.compare(a.name, b.name))
  return [...dirs, ...files]
}

export const vaultService = new VaultService()
