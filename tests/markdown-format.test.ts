import { describe, expect, it } from 'vitest'
import {
  HORIZONTAL_RULE,
  TABLE_TEMPLATE,
  hasBlockFormat,
  makeLink,
  setBlockFormat,
  toggleInlineWrap,
  type BlockFormat,
  type TextEdit
} from '../src/shared/markdown-format'

function applyEdit(text: string, edit: TextEdit | null): string {
  if (!edit) return text
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to)
}

function applyEdits(text: string, edits: TextEdit[]): string {
  let next = text
  for (const edit of [...edits].sort((a, b) => b.from - a.from)) {
    next = next.slice(0, edit.from) + edit.insert + next.slice(edit.to)
  }
  return next
}

const heading = (level: number): BlockFormat => ({ kind: 'heading', level })
const quote: BlockFormat = { kind: 'quote' }
const ul: BlockFormat = { kind: 'ul' }
const ol: BlockFormat = { kind: 'ol' }
const task: BlockFormat = { kind: 'task' }

describe('setBlockFormat 标题', () => {
  it('在普通行首插入标题标记', () => {
    expect(applyEdit('标题', setBlockFormat('标题', heading(1), 'on'))).toBe('# 标题')
    expect(applyEdit('标题', setBlockFormat('标题', heading(3), 'on'))).toBe('### 标题')
  })

  it('已是同级标题时不再重复添加', () => {
    expect(setBlockFormat('## 标题', heading(2), 'on')).toBeNull()
  })

  it('关闭时移除标题标记', () => {
    expect(applyEdit('## 标题', setBlockFormat('## 标题', heading(2), 'off'))).toBe('标题')
    expect(applyEdit('### 标题', setBlockFormat('### 标题', heading(0), 'off'))).toBe('标题')
  })

  it('不同级别时替换标记', () => {
    expect(applyEdit('### 标题', setBlockFormat('### 标题', heading(1), 'on'))).toBe('# 标题')
  })

  it('没有空格前缀的井号不是标题', () => {
    expect(applyEdit('#标签', setBlockFormat('#标签', heading(1), 'on'))).toBe('# #标签')
  })

  it('空行可以直接建立标题', () => {
    expect(applyEdit('', setBlockFormat('', heading(2), 'on'))).toBe('## ')
  })
})

describe('setBlockFormat 引用与列表', () => {
  it('添加和取消引用', () => {
    expect(applyEdit('引用', setBlockFormat('引用', quote, 'on'))).toBe('> 引用')
    expect(applyEdit('> 引用', setBlockFormat('> 引用', quote, 'off'))).toBe('引用')
  })

  it('引用与标题可以叠加，标题在引用内部', () => {
    expect(applyEdit('# 标题', setBlockFormat('# 标题', quote, 'on'))).toBe('> # 标题')
    expect(applyEdit('> # 标题', setBlockFormat('> # 标题', heading(2), 'on'))).toBe('> ## 标题')
    expect(applyEdit('> # 标题', setBlockFormat('> # 标题', heading(0), 'off'))).toBe('> 标题')
  })

  it('无序列表与有序列表互相替换', () => {
    expect(applyEdit('项', setBlockFormat('项', ul, 'on'))).toBe('- 项')
    expect(applyEdit('项', setBlockFormat('项', ol, 'on'))).toBe('1. 项')
    expect(applyEdit('- 项', setBlockFormat('- 项', ol, 'on'))).toBe('1. 项')
    expect(applyEdit('2. 项', setBlockFormat('2. 项', ul, 'on'))).toBe('- 项')
  })

  it('任务列表与普通列表互相替换', () => {
    expect(applyEdit('- 项', setBlockFormat('- 项', task, 'on'))).toBe('- [ ] 项')
    expect(applyEdit('- [x] 完成', setBlockFormat('- [x] 完成', task, 'off'))).toBe('完成')
    expect(applyEdit('- [ ] 待办', setBlockFormat('- [ ] 待办', ul, 'on'))).toBe('- 待办')
  })

  it('引用内的列表只切换列表标记', () => {
    expect(applyEdit('> - 项', setBlockFormat('> - 项', ul, 'off'))).toBe('> 项')
    expect(applyEdit('> 项', setBlockFormat('> 项', ul, 'on'))).toBe('> - 项')
  })
})

describe('hasBlockFormat', () => {
  it('识别当前行的块级格式', () => {
    expect(hasBlockFormat('# 标题', heading(0))).toBe(true)
    expect(hasBlockFormat('# 标题', heading(1))).toBe(true)
    expect(hasBlockFormat('# 标题', heading(2))).toBe(false)
    expect(hasBlockFormat('> - 项', ul)).toBe(true)
    expect(hasBlockFormat('> - 项', quote)).toBe(true)
    expect(hasBlockFormat('普通行', ul)).toBe(false)
  })
})

describe('toggleInlineWrap', () => {
  it('包裹选中文字', () => {
    const result = toggleInlineWrap('hello', 0, 5, '**', '**')
    expect(applyEdits('hello', result.edits)).toBe('**hello**')
    expect(result).toMatchObject({ from: 2, to: 7 })
  })

  it('选区外已有标记时取消包裹', () => {
    const result = toggleInlineWrap('**hello**', 2, 7, '**', '**')
    expect(applyEdits('**hello**', result.edits)).toBe('hello')
    expect(result).toMatchObject({ from: 0, to: 5 })
  })

  it('选区包含标记时取消包裹', () => {
    const result = toggleInlineWrap('**hello**', 0, 9, '**', '**')
    expect(applyEdits('**hello**', result.edits)).toBe('hello')
    expect(result).toMatchObject({ from: 0, to: 5 })
  })

  it('加粗选区再设为斜体时不会误判为已有斜体', () => {
    const result = toggleInlineWrap('**hello**', 2, 7, '*', '*')
    expect(applyEdits('**hello**', result.edits)).toBe('***hello***')
    expect(result).toMatchObject({ from: 3, to: 8 })
  })

  it('斜体可正常取消', () => {
    const result = toggleInlineWrap('*hello*', 1, 6, '*', '*')
    expect(applyEdits('*hello*', result.edits)).toBe('hello')
    expect(result).toMatchObject({ from: 0, to: 5 })
  })

  it('无选区时插入成对标记并把光标放到中间', () => {
    const result = toggleInlineWrap('ab', 1, 1, '**', '**')
    expect(applyEdits('ab', result.edits)).toBe('a****b')
    expect(result).toMatchObject({ from: 3, to: 3 })
  })

  it('光标位于空标记对中间时再次触发会移除标记', () => {
    const result = toggleInlineWrap('a****b', 3, 3, '**', '**')
    expect(applyEdits('a****b', result.edits)).toBe('ab')
    expect(result).toMatchObject({ from: 1, to: 1 })
  })

  it('支持删除线与行内代码', () => {
    expect(applyEdits('x', toggleInlineWrap('x', 0, 1, '~~', '~~').edits)).toBe('~~x~~')
    expect(applyEdits('x', toggleInlineWrap('x', 0, 1, '`', '`').edits)).toBe('`x`')
  })

  it('多行选区整体包裹', () => {
    const result = toggleInlineWrap('a\nb', 0, 3, '**', '**')
    expect(applyEdits('a\nb', result.edits)).toBe('**a\nb**')
  })
})

describe('makeLink', () => {
  it('选中文字时生成链接并把光标放进括号', () => {
    const result = makeLink('文字', 0, 2)
    expect(applyEdits('文字', result.edits)).toBe('[文字]()')
    expect(result).toMatchObject({ from: 5, to: 5 })
  })

  it('无选区时插入占位文字', () => {
    const result = makeLink('ab', 2, 2)
    expect(applyEdits('ab', result.edits)).toBe('ab[链接]()')
    expect(result).toMatchObject({ from: 7, to: 7 })
  })
})

describe('表格与分割线模板', () => {
  it('表格模板包含表头、分隔行和一行空单元格', () => {
    const lines = TABLE_TEMPLATE.split('\n')
    expect(lines).toHaveLength(3)
    const header = lines[0].split('|').filter((cell) => cell.trim() !== '')
    const divider = lines[1].split('|').filter((cell) => cell.trim() !== '')
    expect(header).toHaveLength(2)
    expect(divider).toHaveLength(2)
    expect(divider.every((cell) => /^\s*---\s*$/.test(cell))).toBe(true)
    expect(lines[2]).toContain('|  |')
  })

  it('分割线常量是标准 Markdown', () => {
    expect(HORIZONTAL_RULE).toBe('---')
  })
})
