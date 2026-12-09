import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { VaultMeta } from '../../shared/types'

export function vaultMetaPath(root: string): string {
  return path.join(root, '.kb', 'vault.json')
}

/** 读取库元数据；缺失或损坏时回退为目录名 */
export function readVaultMeta(root: string): VaultMeta {
  const fallback: VaultMeta = { name: path.basename(root) || root, remark: '', intro: '' }
  try {
    const raw = JSON.parse(readFileSync(vaultMetaPath(root), 'utf8')) as Partial<VaultMeta>
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    return {
      name: name || fallback.name,
      remark: typeof raw.remark === 'string' ? raw.remark.trim() : '',
      intro: typeof raw.intro === 'string' ? raw.intro.trim() : ''
    }
  } catch {
    return fallback
  }
}

export function writeVaultMeta(root: string, meta: VaultMeta): VaultMeta {
  const safe: VaultMeta = {
    name: meta.name.trim() || path.basename(root) || root,
    remark: meta.remark.trim(),
    intro: meta.intro.trim()
  }
  mkdirSync(path.join(root, '.kb'), { recursive: true })
  writeFileSync(vaultMetaPath(root), `${JSON.stringify(safe, null, 2)}\n`, 'utf8')
  return safe
}

/**
 * 新建知识库目录：不存在则创建；已存在时要求为空目录；
 * 若已含 vault.json 则提示直接打开。
 */
export function createVaultDir(dir: string, meta: VaultMeta): string {
  const root = path.resolve(dir)
  if (existsSync(root)) {
    if (existsSync(vaultMetaPath(root))) {
      throw new Error('该文件夹已是知识库，可直接打开')
    }
    if (readdirSync(root).length > 0) {
      throw new Error('目标文件夹非空，请换一个位置或先打开该知识库')
    }
  } else {
    mkdirSync(root, { recursive: true })
  }
  writeVaultMeta(root, meta)
  return root
}
