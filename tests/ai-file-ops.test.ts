import { describe, expect, it } from 'vitest'
import {
  MAX_FILE_OPS,
  applyAppend,
  opKey,
  parseFileOpsPayload,
  summarizeContentChange
} from '../src/shared/ai-file-ops'
import type { AiFileOpSuggestion } from '../src/shared/types'

function context(overrides: Partial<Parameters<typeof parseFileOpsPayload>[1]> = {}) {
  return {
    scopeDir: '',
    existingPaths: new Set(['a.md', 'b.md', '笔记/c.md']),
    dirs: new Set(['', '笔记']),
    fullTextPaths: new Set(['a.md']),
    ...overrides
  }
}

function payload(operations: unknown[], reply = '已完成'): string {
  return JSON.stringify({ reply, operations })
}

function kinds(operations: AiFileOpSuggestion[]): string[] {
  return operations.map((op) => op.kind)
}

describe('parseFileOpsPayload', () => {
  it('解析合法的混合方案并规范内容结尾换行', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: 'd.md', content: '# D\n正文', reason: '新建' },
        { op: 'update', path: 'a.md', content: '# A2', reason: '改写' },
        { op: 'append', path: 'b.md', content: '补充一段', reason: '追加' },
        { op: 'move', path: '笔记/c.md', to: 'c.md', reason: '移到根目录' }
      ]),
      context()
    )
    expect(result.reply).toBe('已完成')
    expect(kinds(result.operations)).toEqual(['create', 'update', 'append', 'move'])
    expect(result.operations[0].content).toBe('# D\n正文\n')
    expect(result.operations[1].content).toBe('# A2\n')
    expect(result.operations[3]).toMatchObject({ path: '笔记/c.md', to: 'c.md' })
    expect(result.rejected).toBe(0)
  })

  it('非法 JSON 返回空方案', () => {
    expect(parseFileOpsPayload('不是 JSON', context())).toEqual({
      reply: '',
      operations: [],
      rejected: 0
    })
  })

  it('拒绝越界、绝对路径与非 Markdown', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: '../x.md', content: 'x' },
        { op: 'create', path: '/abs.md', content: 'x' },
        { op: 'create', path: 'C:/x.md', content: 'x' },
        { op: 'create', path: 'x.txt', content: 'x' }
      ]),
      context()
    )
    expect(result.operations).toEqual([])
    expect(result.rejected).toBe(4)
  })

  it('拒绝保留目录下的路径', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: 'plugins/x.md', content: 'x' },
        { op: 'create', path: '.kb/vault.md', content: 'x' },
        { op: 'move', path: 'a.md', to: 'plugins/a.md' }
      ]),
      context({ dirs: new Set(['', '笔记', 'plugins', '.kb']) })
    )
    expect(result.operations).toEqual([])
    expect(result.rejected).toBe(3)
  })

  it('拒绝应用自管文件', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: '学习日志.md', content: 'x' },
        { op: 'create', path: '错题本.md', content: 'x' },
        { op: 'create', path: '学习进度.md', content: 'x' }
      ]),
      context()
    )
    expect(result.operations).toEqual([])
    expect(result.rejected).toBe(3)
  })

  it('新建要求目标不存在、父文件夹存在且内容非空', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: 'a.md', content: '# 重复' },
        { op: 'create', path: '不存在/x.md', content: '# 无目录' },
        { op: 'create', path: 'empty.md', content: '   ' }
      ]),
      context()
    )
    expect(result.operations).toEqual([])
    expect(result.rejected).toBe(3)
  })

  it('整篇修改只允许已提供全文的笔记', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'update', path: 'b.md', content: '# B2' },
        { op: 'update', path: 'a.md', content: '# A2' }
      ]),
      context()
    )
    expect(kinds(result.operations)).toEqual(['update'])
    expect(result.operations[0].path).toBe('a.md')
    expect(result.rejected).toBe(1)
  })

  it('追加要求目标存在', () => {
    const result = parseFileOpsPayload(
      payload([{ op: 'append', path: 'missing.md', content: '补充' }]),
      context()
    )
    expect(result.operations).toEqual([])
    expect(result.rejected).toBe(1)
  })

  it('移动要求目标不存在、来源存在且同范围内', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'move', path: 'a.md', to: 'b.md' },
        { op: 'move', path: 'a.md', to: 'a.md' },
        { op: 'move', path: 'missing.md', to: 'moved.md' },
        { op: 'move', path: 'a.md', to: '不存在/a.md' }
      ]),
      context()
    )
    expect(result.operations).toEqual([])
    expect(result.rejected).toBe(4)
  })

  it('同一路径的重复操作与移动冲突只保留第一个', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: 'x.md', content: '# X' },
        { op: 'create', path: 'x.md', content: '# X2' },
        { op: 'move', path: 'a.md', to: 'moved.md' },
        { op: 'append', path: 'moved.md', content: '补充' }
      ]),
      context()
    )
    expect(result.operations).toHaveLength(2)
    expect(result.operations.map((op) => op.kind)).toEqual(['create', 'move'])
    expect(result.rejected).toBe(2)
  })

  it('操作数量按上限截断', () => {
    const operations = Array.from({ length: MAX_FILE_OPS + 1 }, (_, index) => ({
      op: 'create',
      path: `new-${index}.md`,
      content: `# ${index}`
    }))
    const result = parseFileOpsPayload(payload(operations), context())
    expect(result.operations).toHaveLength(MAX_FILE_OPS)
    expect(result.rejected).toBe(1)
  })

  it('范围内的新建、追加与移动可以通过，范围外被拒绝', () => {
    const result = parseFileOpsPayload(
      payload([
        { op: 'create', path: '笔记/new.md', content: '# 新笔记' },
        { op: 'append', path: '笔记/c.md', content: '补充' },
        { op: 'create', path: 'root.md', content: '# 根目录' },
        { op: 'move', path: 'b.md', to: '笔记/b.md' }
      ]),
      context({ scopeDir: '笔记' })
    )
    expect(result.operations).toHaveLength(2)
    expect(result.operations.map((op) => op.path)).toEqual(['笔记/new.md', '笔记/c.md'])
    expect(result.rejected).toBe(2)
  })

  it('反斜杠路径按正斜杠规范化', () => {
    const result = parseFileOpsPayload(
      payload([{ op: 'append', path: '笔记\\c.md', content: '补充' }]),
      context()
    )
    expect(result.operations[0].path).toBe('笔记/c.md')
  })
})

describe('applyAppend', () => {
  it('追加内容前保留空行并统一结尾换行', () => {
    expect(applyAppend('# A\n\n正文\n', '补充')).toBe('# A\n\n正文\n\n补充\n')
  })

  it('空笔记直接写入追加内容', () => {
    expect(applyAppend('', '补充')).toBe('补充\n')
  })
})

describe('summarizeContentChange', () => {
  it('内容一致时明确说明', () => {
    expect(summarizeContentChange('# A\n', '# A\n')).toBe('没有内容变化')
  })

  it('末尾追加按新增行数统计', () => {
    expect(summarizeContentChange('# A\n', '# A\n\n补充\n')).toBe('新增 2 行')
  })

  it('中间修改同时统计新增与删除', () => {
    expect(summarizeContentChange('a\nb\nc', 'a\nx\nc')).toBe('新增 1 行，删除 1 行')
  })

  it('纯删除统计删除行数', () => {
    expect(summarizeContentChange('a\nb\n', 'a\n')).toBe('删除 1 行')
  })
})

describe('opKey', () => {
  it('同操作生成稳定键，不同目标生成不同键', () => {
    const a: AiFileOpSuggestion = { kind: 'append', path: 'a.md', reason: '' }
    const b: AiFileOpSuggestion = { kind: 'move', path: 'a.md', to: 'b.md', reason: '' }
    expect(opKey(a)).toBe(opKey({ ...a }))
    expect(opKey(a)).not.toBe(opKey(b))
  })
})
