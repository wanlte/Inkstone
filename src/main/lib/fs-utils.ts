import { createHash } from 'node:crypto'
import { readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isReservedRel } from '../../shared/reserved-paths'

export function isMarkdown(name: string): boolean {
  return name.toLowerCase().endsWith('.md')
}

export function hashContent(content: string): string {
  return createHash('sha1').update(content).digest('hex')
}

export function toRelPath(root: string, absPath: string): string {
  return path.relative(root, absPath).split(path.sep).join('/')
}

export function resolveInsideVault(root: string, rel: string): string {
  const rootAbs = path.resolve(root)
  const abs = path.resolve(rootAbs, rel)
  if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) {
    throw new Error(`路径越出仓库范围: ${rel}`)
  }
  return abs
}

export async function readTextFile(absPath: string): Promise<string> {
  return readFile(absPath, 'utf8')
}

export async function writeTextFileAtomic(absPath: string, content: string): Promise<void> {
  const tmpPath = `${absPath}.tmp-${process.pid}-${Date.now()}`
  await writeFile(tmpPath, content, 'utf8')
  try {
    await rename(tmpPath, absPath)
  } catch (err) {
    await unlink(tmpPath).catch(() => undefined)
    throw err
  }
}

export async function fileMtime(absPath: string): Promise<number> {
  const info = await stat(absPath)
  return info.mtimeMs
}

export async function listMarkdownFiles(root: string, scopeRel = ''): Promise<string[]> {
  const files: string[] = []
  const startDir = scopeRel ? resolveInsideVault(root, scopeRel) : root

  async function walk(dir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (isReservedRel(toRelPath(root, abs))) continue
        await walk(abs)
      } else if (entry.isFile() && isMarkdown(entry.name)) {
        files.push(toRelPath(root, abs))
      }
    }
  }

  await walk(startDir)
  return files.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
}
