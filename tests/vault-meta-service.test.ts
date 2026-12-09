import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createVaultDir,
  readVaultMeta,
  writeVaultMeta
} from '../src/main/services/vault-meta-service'

let workDir = ''
let vault = ''

beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-meta-'))
  vault = path.join(workDir, '我的库')
  mkdirSync(vault, { recursive: true })
})

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true })
})

describe('readVaultMeta', () => {
  it('缺失 vault.json 时回退目录名', () => {
    expect(readVaultMeta(vault)).toEqual({ name: '我的库', remark: '', intro: '' })
  })

  it('损坏 JSON 回退目录名', () => {
    mkdirSync(path.join(vault, '.kb'), { recursive: true })
    writeFileSync(path.join(vault, '.kb', 'vault.json'), 'not json', 'utf8')
    expect(readVaultMeta(vault)).toEqual({ name: '我的库', remark: '', intro: '' })
  })
})

describe('writeVaultMeta', () => {
  it('写入 .kb/vault.json 且可读回', () => {
    writeVaultMeta(vault, { name: '学习库', remark: '计算机网络 408', intro: '备考笔记' })
    const raw = readFileSync(path.join(vault, '.kb', 'vault.json'), 'utf8')
    expect(JSON.parse(raw)).toEqual({
      name: '学习库',
      remark: '计算机网络 408',
      intro: '备考笔记'
    })
    expect(readVaultMeta(vault)).toEqual({
      name: '学习库',
      remark: '计算机网络 408',
      intro: '备考笔记'
    })
  })

  it('名称留空时回退目录名', () => {
    writeVaultMeta(vault, { name: '   ', remark: '', intro: '' })
    expect(readVaultMeta(vault).name).toBe('我的库')
  })
})

describe('createVaultDir', () => {
  it('新建目录并写入元数据', () => {
    const dir = path.join(workDir, '新库', 'inner')
    const created = createVaultDir(dir, { name: '新库', remark: '备注', intro: '介绍' })
    expect(created).toBe(path.resolve(dir))
    expect(readVaultMeta(created)).toEqual({ name: '新库', remark: '备注', intro: '介绍' })
  })

  it('空目录可直接使用', () => {
    const created = createVaultDir(vault, { name: '空目录库', remark: '', intro: '' })
    expect(readVaultMeta(created).name).toBe('空目录库')
  })

  it('非空目录拒绝创建', () => {
    writeFileSync(path.join(vault, '旧笔记.md'), '# 旧笔记', 'utf8')
    expect(() => createVaultDir(vault, { name: '库', remark: '', intro: '' })).toThrow('非空')
  })

  it('已有知识库时提示直接打开', () => {
    writeVaultMeta(vault, { name: '已有库', remark: '', intro: '' })
    expect(() => createVaultDir(vault, { name: '库', remark: '', intro: '' })).toThrow(
      '已是知识库'
    )
  })
})
