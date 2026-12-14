import { EditorView } from '@codemirror/view'
import { findUnlinkedOccurrence } from '@shared/link-mentions'
import { applyFormatAction, type FormatAction } from '../components/editor/format-commands'

let activeView: EditorView | null = null

export function registerEditorView(view: EditorView | null): void {
  activeView = view
}

export function runEditorAction(action: FormatAction): boolean {
  if (!activeView) return false
  activeView.focus()
  return applyFormatAction(activeView, action)
}

function focusAt(view: EditorView, pos: number): void {
  view.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: 'center' })
  })
  view.focus()
}

/** 把 1-based 行号夹到文档范围；空文档视为 1 行 */
export function clampLine(line: number, totalLines: number): number {
  return Math.min(Math.max(Math.floor(line), 1), Math.max(totalLines, 1))
}

/** 目录 line 跳转：定位到指定行并居中聚焦；无编辑器返回 false */
export function revealLineInEditor(line: number): boolean {
  if (!activeView) return false
  const target = clampLine(line, activeView.state.doc.lines)
  const pos = activeView.state.doc.line(target).from
  focusAt(activeView, pos)
  return true
}

/** 把正文中首个未链接的出现替换为 [[链接]]，失败返回 false */
export function replaceFirstUnlinkedOccurrence(term: string, linkText: string): boolean {
  if (!activeView) return false
  const doc = activeView.state.doc.toString()
  const index = findUnlinkedOccurrence(doc, term)
  if (index < 0) return false
  activeView.dispatch({
    changes: { from: index, to: index + term.length, insert: linkText }
  })
  focusAt(activeView, index + linkText.length)
  return true
}

export function insertAtCursor(text: string): boolean {
  if (!activeView) return false
  const { from, to } = activeView.state.selection.main
  activeView.dispatch({ changes: { from, to, insert: text } })
  focusAt(activeView, from + text.length)
  return true
}

const RELATED_HEADING = '## 相关笔记'

/** 在文末「## 相关笔记」节追加列表项，没有该节则创建 */
export function appendToRelatedSection(title: string): boolean {
  if (!activeView) return false
  const doc = activeView.state.doc.toString()
  const item = `- [[${title}]]`
  if (doc.includes(item)) return true

  const lines = doc.split('\n')
  const starts: number[] = []
  let offset = 0
  for (const line of lines) {
    starts.push(offset)
    offset += line.length + 1
  }

  let insertPos = -1
  let insertText = ''
  const headingIndex = lines.findIndex((line) => line.trim() === RELATED_HEADING)

  if (headingIndex >= 0) {
    let lastContent = -1
    for (let i = headingIndex + 1; i < lines.length; i++) {
      if (/^#{1,6}\s/.test(lines[i])) break
      if (lines[i].trim() !== '') lastContent = i
    }
    if (lastContent >= 0) {
      insertPos = starts[lastContent] + lines[lastContent].length + 1
      insertText = `${item}\n`
    } else {
      insertPos = starts[headingIndex] + lines[headingIndex].length + 1
      insertText = `${item}\n`
    }
    if (insertPos > doc.length) insertPos = doc.length
  } else {
    insertPos = doc.length
    const prefix = doc.length === 0 ? '' : doc.endsWith('\n') ? '\n' : '\n\n'
    insertText = `${prefix}${RELATED_HEADING}\n${item}\n`
  }

  activeView.dispatch({ changes: { from: insertPos, insert: insertText } })
  focusAt(activeView, insertPos + insertText.length)
  return true
}
