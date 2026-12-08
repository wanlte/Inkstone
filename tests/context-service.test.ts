import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { isManagedFile } from '../src/shared/app-files'
import { collectChatContext, readProgressDigest } from '../src/main/services/context-service'
import { rebuildIndexes } from '../src/main/services/indexer'
import { vaultService } from '../src/main/services/vault-service'

describe('collectChatContext（test-vault 集成）', () => {
  beforeAll(async () => {
    await vaultService.open(path.resolve('test-vault'))
    const root = vaultService.currentRoot
    if (!root) throw new Error('test-vault 打开失败')
    await rebuildIndexes(root)
  })

  it('当前节点笔记排在最前，且不含受管文件', async () => {
    const notes = await collectChatContext(
      '笔记',
      { title: '链接示例', notePath: '笔记/链接示例.md' },
      '链接示例'
    )
    expect(notes[0]?.rel).toBe('笔记/链接示例.md')
    expect(notes.every((note) => !isManagedFile(note.rel))).toBe(true)
  })

  it('不存在的学习范围不抛错', async () => {
    const notes = await collectChatContext('不存在的目录', null, '网络')
    expect(Array.isArray(notes)).toBe(true)
  })

  it('readProgressDigest 返回字符串（无进度文件时为空串）', async () => {
    expect(typeof (await readProgressDigest())).toBe('string')
  })
})
