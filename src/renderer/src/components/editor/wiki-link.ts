import { syntaxTree } from '@codemirror/language'
import { RangeSetBuilder, type Extension } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'
import { extractLinks, linkAtOffsetInLine } from '@shared/wikilink'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'

const CODE_NODES = new Set(['FencedCode', 'CodeBlock', 'InlineCode'])
const wikiLinkMark = Decoration.mark({ class: 'cm-wikilink' })

function inCode(view: EditorView, pos: number): boolean {
  let node = syntaxTree(view.state).resolveInner(pos, 1)
  while (true) {
    if (CODE_NODES.has(node.name)) return true
    const parent = node.parent
    if (!parent) return false
    node = parent
  }
}

function buildDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  for (const range of view.visibleRanges) {
    let line = view.state.doc.lineAt(range.from)
    while (true) {
      for (const link of extractLinks(line.text)) {
        const from = line.from + link.start
        const to = line.from + link.end
        if (to < range.from || from > range.to) continue
        if (inCode(view, from)) continue
        builder.add(from, to, wikiLinkMark)
      }
      if (line.to + 1 > range.to) break
      line = view.state.doc.lineAt(line.to + 1)
    }
  }
  return builder.finish()
}

const wikiLinkDecorations = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view)
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDecorations(update.view)
      }
    }
  },
  { decorations: (value) => value.decorations }
)

const wikiLinkClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return false
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (pos === null) return false
    const line = view.state.doc.lineAt(pos)
    const link = linkAtOffsetInLine(line.text, pos - line.from)
    if (!link || inCode(view, pos)) return false

    const source = useDocStore.getState().path
    if (!source) return false

    event.preventDefault()
    void api.links
      .resolve(source, link.target)
      .then((resolved) => {
        if (resolved) void useDocStore.getState().openFile(resolved)
      })
      .catch(() => undefined)
    return true
  }
})

export function wikiLinkExtension(): Extension {
  return [wikiLinkDecorations, wikiLinkClick]
}
