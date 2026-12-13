import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const trashed = vi.hoisted(() => [] as string[])

vi.mock('electron', () => ({
  shell: {
    trashItem: async (target: string): Promise<void> => {
      trashed.push(target)
    }
  },
  BrowserWindow: { getAllWindows: () => [] }
}))

import {
  createNote,
  makeDirectory,
  relocateFile,
  trashEntry
} from '../src/main/services/file-ops'

let workDir = ''
let root = ''

function seed(rel: string, content: string | Buffer = `# ${rel}\n`): void {
  const abs = path.join(root, ...rel.split('/'))
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, content)
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-archive-'))
  root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
  trashed.length = 0
})

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true })
})

describe('trashEntry 归档删除', () => {
  it('笔记移入 .archive 而不是系统回收站', async () => {
    seed('a.md', '# A\n正文\n')
    await trashEntry(root, 'a.md')
    expect(existsSync(path.join(root, 'a.md'))).toBe(false)
    expect(readFileSync(path.join(root, '.archive', 'a.md'), 'utf8')).toBe('# A\n正文\n')
    expect(trashed).toHaveLength(0)
  })

  it('文件夹整体移入 .archive', async () => {
    seed('笔记/b.md', '# B\n')
    seed('笔记/子/c.md', '# C\n')
    await trashEntry(root, '笔记')
    expect(existsSync(path.join(root, '笔记'))).toBe(false)
    expect(readFileSync(path.join(root, '.archive', '笔记', 'b.md'), 'utf8')).toBe('# B\n')
    expect(readFileSync(path.join(root, '.archive', '笔记', '子', 'c.md'), 'utf8')).toBe('# C\n')
  })

  it('重名时追加时间戳', async () => {
    seed('.archive/a.md', '# 旧\n')
    seed('a.md', '# 新\n')
    await trashEntry(root, 'a.md')
    const names = readdirSync(path.join(root, '.archive'))
    expect(names).toHaveLength(2)
    expect(names.some((name) => /^a-\d{8}-\d{6}\.md$/.test(name))).toBe(true)
  })

  it('只读文档 PDF / Word / PPT 也能移入 .archive（G4 回归）', async () => {
    for (const name of ['报告.pdf', '方案.docx', '演示.pptx']) {
      seed(name, Buffer.from('%PDF-1.7 mock'))
      await trashEntry(root, name)
      expect(existsSync(path.join(root, name))).toBe(false)
      expect(existsSync(path.join(root, '.archive', name))).toBe(true)
    }
  })

  it('工具产物 .csv 也能删除；未知扩展名仍拒绝', async () => {
    seed('数据.csv', 'a,b\n1,2\n')
    await trashEntry(root, '数据.csv')
    expect(existsSync(path.join(root, '.archive', '数据.csv'))).toBe(true)
    seed('病毒.exe', 'x')
    await expect(trashEntry(root, '病毒.exe')).rejects.toThrow('只能删除')
  })
})

describe('保留目录拒绝写入', () => {
  it('不能新建、建目录、移动或删除保留路径', async () => {
    await expect(createNote(root, 'plugins/x.md', '# x\n')).rejects.toThrow('保留')
    await expect(makeDirectory(root, '.kb/子目录')).rejects.toThrow('保留')
    seed('a.md')
    await expect(relocateFile(root, 'a.md', 'plugins/a.md', false)).rejects.toThrow('保留')
    await expect(trashEntry(root, 'plugins')).rejects.toThrow('保留')
  })
})
