import type { EditorState, Extension, TransactionSpec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import type { Command, EditorView } from '@codemirror/view'
import {
  HORIZONTAL_RULE,
  TABLE_TEMPLATE,
  hasBlockFormat,
  makeLink,
  setBlockFormat,
  toggleInlineWrap,
  type BlockFormat
} from '@shared/markdown-format'

export type FormatAction =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  | 'quote'
  | 'ul'
  | 'ol'
  | 'task'
  | 'table'
  | 'hr'

function selectedLineNumbers(state: EditorState): number[] {
  const numbers = new Set<number>()
  for (const range of state.selection.ranges) {
    const start = state.doc.lineAt(range.from).number
    let end = state.doc.lineAt(range.to).number
    if (range.to > range.from && state.doc.lineAt(range.to).from === range.to) end -= 1
    for (let number = start; number <= Math.max(start, end); number += 1) numbers.add(number)
  }
  return [...numbers].sort((a, b) => a - b)
}

function dispatchLineEdits(
  view: EditorView,
  state: EditorState,
  lines: number[],
  target: BlockFormat,
  mode: 'on' | 'off'
): boolean {
  const changes: { from: number; to: number; insert: string }[] = []
  for (const number of lines) {
    const line = state.doc.line(number)
    const edit = setBlockFormat(line.text, target, mode)
    if (edit) changes.push({ from: line.from + edit.from, to: line.from + edit.to, insert: edit.insert })
  }
  if (changes.length === 0) return false
  const changeSet = state.changes(changes)
  view.dispatch({
    changes: changeSet,
    selection: state.selection.map(changeSet, 1)
  })
  return true
}

function runBlockFormat(view: EditorView, target: BlockFormat): boolean {
  const state = view.state
  const lines = selectedLineNumbers(state)
  if (lines.length === 0) return false
  const mode = hasBlockFormat(state.doc.line(lines[0]).text, target) ? 'off' : 'on'
  return dispatchLineEdits(view, state, lines, target, mode)
}

function clearHeading(view: EditorView): boolean {
  const state = view.state
  const lines = selectedLineNumbers(state)
  return dispatchLineEdits(view, state, lines, { kind: 'heading', level: 0 }, 'off')
}

function runInline(view: EditorView, open: string, close: string): boolean {
  const state = view.state
  const range = state.selection.main
  const result = toggleInlineWrap(state.doc.toString(), range.from, range.to, open, close)
  const spec: TransactionSpec = {
    changes: result.edits,
    selection: { anchor: result.from, head: result.to }
  }
  view.dispatch(spec)
  return true
}

function runLink(view: EditorView): boolean {
  const state = view.state
  const range = state.selection.main
  const result = makeLink(state.doc.toString(), range.from, range.to)
  const spec: TransactionSpec = {
    changes: result.edits,
    selection: { anchor: result.from, head: result.to }
  }
  view.dispatch(spec)
  return true
}

function runTable(view: EditorView): boolean {
  const state = view.state
  const line = state.doc.lineAt(state.selection.main.from)
  const empty = line.text.trim() === ''
  const from = empty ? line.from : line.to
  const insert = `${empty ? '' : '\n\n'}${TABLE_TEMPLATE}`
  const placeholder = insert.indexOf('列 1')
  const spec: TransactionSpec = {
    changes: { from, to: line.to, insert },
    selection: {
      anchor: from + placeholder,
      head: from + placeholder + '列 1'.length
    }
  }
  view.dispatch(spec)
  return true
}

function runRule(view: EditorView): boolean {
  const state = view.state
  const line = state.doc.lineAt(state.selection.main.from)
  if (line.text.trim() === '') {
    const spec: TransactionSpec = {
      changes: { from: line.from, to: line.to, insert: HORIZONTAL_RULE },
      selection: { anchor: line.from + HORIZONTAL_RULE.length }
    }
    view.dispatch(spec)
    return true
  }
  const insert = `\n\n${HORIZONTAL_RULE}\n`
  const spec: TransactionSpec = {
    changes: { from: line.to, insert },
    selection: { anchor: line.to + insert.length }
  }
  view.dispatch(spec)
  return true
}

export function applyFormatAction(view: EditorView, action: FormatAction): boolean {
  switch (action) {
    case 'h1':
      return runBlockFormat(view, { kind: 'heading', level: 1 })
    case 'h2':
      return runBlockFormat(view, { kind: 'heading', level: 2 })
    case 'h3':
      return runBlockFormat(view, { kind: 'heading', level: 3 })
    case 'h4':
      return runBlockFormat(view, { kind: 'heading', level: 4 })
    case 'h5':
      return runBlockFormat(view, { kind: 'heading', level: 5 })
    case 'h6':
      return runBlockFormat(view, { kind: 'heading', level: 6 })
    case 'bold':
      return runInline(view, '**', '**')
    case 'italic':
      return runInline(view, '*', '*')
    case 'strike':
      return runInline(view, '~~', '~~')
    case 'code':
      return runInline(view, '`', '`')
    case 'link':
      return runLink(view)
    case 'quote':
      return runBlockFormat(view, { kind: 'quote' })
    case 'ul':
      return runBlockFormat(view, { kind: 'ul' })
    case 'ol':
      return runBlockFormat(view, { kind: 'ol' })
    case 'task':
      return runBlockFormat(view, { kind: 'task' })
    case 'table':
      return runTable(view)
    case 'hr':
      return runRule(view)
  }
}

const headingCommand = (level: number): Command => (view) =>
  level === 0 ? clearHeading(view) : runBlockFormat(view, { kind: 'heading', level })

export function formatKeymap(): Extension {
  return keymap.of([
    { key: 'Mod-1', run: headingCommand(1) },
    { key: 'Mod-2', run: headingCommand(2) },
    { key: 'Mod-3', run: headingCommand(3) },
    { key: 'Mod-4', run: headingCommand(4) },
    { key: 'Mod-5', run: headingCommand(5) },
    { key: 'Mod-6', run: headingCommand(6) },
    { key: 'Mod-0', run: headingCommand(0) },
    { key: 'Mod-b', run: (view) => runInline(view, '**', '**') },
    { key: 'Mod-i', run: (view) => runInline(view, '*', '*') }
  ])
}
