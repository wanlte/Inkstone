import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listMarkdownFiles } from '../src/main/lib/fs-utils'
import { vaultService } from '../src/main/services/vault-service'

let workDir = ''
let root = ''

function write(rel: string): void {
  const abs = path.join(root, ...rel.split('/'))
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, `# ${rel}\n内容`, 'utf8')
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-reserved-'))
  root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
  write('笔记/a.md')
  write('模板/t.md')
  write('plugins/demo/plugin.md')
  write('plugins/demo/其他.md')
  write('.archive/old.md')
  write('.kb/notes.md')
  write('node_modules/dep.md')
  write('.hidden/h.md')
})

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true })
})

describe('listMarkdownFiles 保留目录排除', () => {
  it('不返回 plugins/.archive/.kb 下的 Markdown', async () => {
    const files = await listMarkdownFiles(root)
    expect(files).toEqual(['笔记/a.md', '模板/t.md'])
  })
})

describe('scanTree 保留目录排除', () => {
  it('文件树不出现保留目录', async () => {
    await vaultService.open(root)
    const tree = await vaultService.scanTree()
    const names = tree.map((node) => node.name)
    expect(names).toContain('笔记')
    expect(names).toContain('模板')
    expect(names).not.toContain('plugins')
    expect(names).not.toContain('.archive')
    expect(names).not.toContain('.kb')
    expect(names).not.toContain('node_modules')
  })
})
