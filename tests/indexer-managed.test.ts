import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { rebuildIndexes } from '../src/main/services/indexer'
import { searchIndex } from '../src/main/services/search-index'
import { linkIndex } from '../src/main/services/link-index'

let dir: string

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'kb-managed-'))
  await writeFile(path.join(dir, '正常.md'), '# 正常\n内容', 'utf8')
  await writeFile(path.join(dir, '学习日志.md'), '# 学习日志\n内容', 'utf8')
  await rebuildIndexes(dir)
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

it('管理文件不进入搜索与标题索引', async () => {
  expect(await searchIndex.query(dir, '学习日志')).toHaveLength(0)
  expect(linkIndex.titles().some((t) => t.path === '学习日志.md')).toBe(false)
  expect(linkIndex.titles().some((t) => t.path === '正常.md')).toBe(true)
})
