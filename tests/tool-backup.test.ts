import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

import { backupToArchive } from '../src/main/services/file-ops'

let workDir = ''
let root = ''
beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-backup-'))
  root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function seed(rel: string, content: string): void {
  const abs = path.join(root, ...rel.split('/'))
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, content, 'utf8')
}

it('备份是复制而非移动：原文件仍在，.archive 内有带时间戳副本', async () => {
  seed('报告.pdf', '%PDF-original')
  const archived = await backupToArchive(root, '报告.pdf')
  expect(archived).not.toBeNull()
  expect(archived).toMatch(/^\.archive\/报告-\d{8}-\d{6}\.pdf$/)
  expect(readFileSync(path.join(root, '报告.pdf'), 'utf8')).toBe('%PDF-original')
  expect(readFileSync(path.join(root, archived!), 'utf8')).toBe('%PDF-original')
})

it('备份保留子目录结构；文件不存在返回 null；保留目录返回 null', async () => {
  seed('资料/子/方案.docx', 'word-content')
  const archived = await backupToArchive(root, '资料/子/方案.docx')
  expect(archived).toMatch(/^\.archive\/资料\/子\/方案-\d{8}-\d{6}\.docx$/)
  expect(await backupToArchive(root, '不存在.pdf')).toBeNull()
  expect(await backupToArchive(root, 'plugins/x.md')).toBeNull()
})
