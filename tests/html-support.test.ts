import { describe, expect, it } from 'vitest'
import { isHtmlFile, isMarkdownFile, isSupportedFile } from '../src/shared/file-kind'
import { normalizeFileOpPath, parseFileOpsPayload } from '../src/shared/ai-file-ops'

describe('file-kind', () => {
  it('识别 md / html / htm，大小写不敏感', () => {
    expect(isMarkdownFile('a.md')).toBe(true)
    expect(isMarkdownFile('A.MD')).toBe(true)
    expect(isHtmlFile('page.html')).toBe(true)
    expect(isHtmlFile('page.HTM')).toBe(true)
    expect(isHtmlFile('a.md')).toBe(false)
    expect(isSupportedFile('a.md')).toBe(true)
    expect(isSupportedFile('dir/page.html')).toBe(true)
    expect(isSupportedFile('x.txt')).toBe(false)
    expect(isSupportedFile('x.html.bak')).toBe(false)
  })
})

describe('normalizeFileOpPath 支持 html', () => {
  it('接受 .html 与 .htm', () => {
    expect(normalizeFileOpPath('页面.html')).toBe('页面.html')
    expect(normalizeFileOpPath('dir\\page.htm')).toBe('dir/page.htm')
    expect(normalizeFileOpPath('a.md')).toBe('a.md')
  })

  it('仍拒绝越界、非法字符与其他扩展名', () => {
    expect(normalizeFileOpPath('../x.html')).toBeNull()
    expect(normalizeFileOpPath('/abs.html')).toBeNull()
    expect(normalizeFileOpPath('C:/x.html')).toBeNull()
    expect(normalizeFileOpPath('x.txt')).toBeNull()
    expect(normalizeFileOpPath('x.html.exe')).toBeNull()
    expect(normalizeFileOpPath('plugins/x.html')).toBeNull()
  })
})

describe('parseFileOpsPayload 支持 html', () => {
  const ctx = {
    scopeDir: '',
    existingPaths: new Set(['a.md', '旧页面.html']),
    dirs: new Set(['', '页面']),
    fullTextPaths: new Set(['a.md', '旧页面.html'])
  }

  it('允许新建与整篇改写 html', () => {
    const result = parseFileOpsPayload(
      JSON.stringify({
        reply: 'ok',
        operations: [
          { op: 'create', path: '页面/图表.html', content: '<html><body>hi</body></html>' },
          { op: 'update', path: '旧页面.html', content: '<html><body>new</body></html>' }
        ]
      }),
      ctx
    )
    expect(result.operations.map((op) => op.kind)).toEqual(['create', 'update'])
    expect(result.rejected).toBe(0)
  })

  it('move 不允许改变文件类型', () => {
    const result = parseFileOpsPayload(
      JSON.stringify({
        reply: 'ok',
        operations: [
          { op: 'move', path: 'a.md', to: 'a.html' },
          { op: 'move', path: '旧页面.html', to: '页面/新页面.html' }
        ]
      }),
      ctx
    )
    expect(result.operations).toHaveLength(1)
    expect(result.operations[0]).toMatchObject({ path: '旧页面.html', to: '页面/新页面.html' })
    expect(result.rejected).toBe(1)
  })
})