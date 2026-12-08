import type { Extension, Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'
import { paragraphBlockRange } from './live-preview-rules'

function buildFocusDecorations(view: EditorView): DecorationSet {
  const doc = view.state.doc
  const lines: string[] = []
  for (let number = 1; number <= doc.lines; number += 1) {
    lines.push(doc.line(number).text)
  }
  const headLine = doc.lineAt(view.state.selection.main.head).number - 1
  const { start, end } = paragraphBlockRange(lines, headLine)
  const dim = Decoration.line({ class: 'cm-focus-dim' })
  const ranges: Range<Decoration>[] = []

  for (const visible of view.visibleRanges) {
    let pos = visible.from
    while (pos <= visible.to) {
      const line = doc.lineAt(pos)
      const index = line.number - 1
      if (index < start || index > end) ranges.push(dim.range(line.from))
      pos = line.to + 1
    }
  }

  return Decoration.set(ranges, true)
}

const focusPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildFocusDecorations(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || update.selectionSet) {
        this.decorations = buildFocusDecorations(update.view)
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
)

export function focusModeExtension(): Extension {
  return focusPlugin
}
