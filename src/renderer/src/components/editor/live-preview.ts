import { syntaxTree } from '@codemirror/language'
import type { Extension, Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'
import { headingClass, shouldReveal } from './live-preview-rules'

class BulletWidget extends WidgetType {
  eq(other: BulletWidget): boolean {
    return other instanceof BulletWidget
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'cm-lp-bullet'
    span.textContent = '•'
    return span
  }
}

function buildDecorations(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = []
  const lineClasses = new Map<number, Set<string>>()
  const seen = new Set<string>()
  const doc = view.state.doc
  const selection = view.state.selection.ranges

  const touchesSelection = (from: number, to: number): boolean =>
    selection.some((range) => shouldReveal(range.from, range.to, from, to))

  const addLineClass = (lineFrom: number, className: string): void => {
    let classes = lineClasses.get(lineFrom)
    if (!classes) {
      classes = new Set()
      lineClasses.set(lineFrom, classes)
    }
    classes.add(className)
  }

  const addMark = (from: number, to: number, className: string): void => {
    if (from >= to) return
    const key = `m:${from}:${to}:${className}`
    if (seen.has(key)) return
    seen.add(key)
    ranges.push(Decoration.mark({ class: className }).range(from, to))
  }

  const addReplace = (from: number, to: number): void => {
    if (from >= to) return
    const key = `r:${from}:${to}`
    if (seen.has(key)) return
    seen.add(key)
    ranges.push(Decoration.replace({}).range(from, to))
  }

  const addBullet = (from: number, to: number): void => {
    const key = `w:${from}:${to}`
    if (seen.has(key)) return
    seen.add(key)
    ranges.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to))
  }

  const hideWithSpace = (from: number, to: number): void => {
    const end = doc.sliceString(to, to + 1) === ' ' ? to + 1 : to
    addReplace(from, end)
  }

  const addLineClassesForRange = (from: number, to: number, className: string): void => {
    const lastLine = doc.lineAt(to).number
    for (let number = doc.lineAt(from).number; number <= lastLine; number += 1) {
      addLineClass(doc.line(number).from, className)
    }
  }

  for (const visible of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from: visible.from,
      to: visible.to,
      enter: (ref) => {
        const name = ref.name
        const from = ref.from
        const to = ref.to

        if (name.startsWith('ATXHeading')) {
          const heading = headingClass(name)
          if (heading) addLineClass(doc.lineAt(from).from, heading)
          return
        }

        if (name === 'SetextHeading1' || name === 'SetextHeading2') {
          const heading = headingClass(name)
          const lastLine = doc.lineAt(to).number
          for (let number = doc.lineAt(from).number; number <= lastLine; number += 1) {
            const line = doc.line(number)
            const isUnderline = /^[=-]+\s*$/.test(line.text)
            addLineClass(line.from, isUnderline ? 'cm-lp-dim' : (heading ?? 'cm-lp-h1'))
          }
          return
        }

        if (name === 'Blockquote') {
          addLineClassesForRange(from, to, 'cm-lp-quote')
          return
        }

        if (name === 'FencedCode') {
          addLineClassesForRange(from, to, 'cm-lp-codeblock')
          return
        }

        if (name === 'StrongEmphasis') {
          addMark(from, to, 'cm-lp-strong')
          return
        }

        if (name === 'Emphasis') {
          addMark(from, to, 'cm-lp-em')
          return
        }

        if (name === 'Strikethrough') {
          addMark(from, to, 'cm-lp-strike')
          return
        }

        if (name === 'InlineCode') {
          addMark(from, to, 'cm-lp-inline-code')
          return
        }

        if (name === 'Link') {
          addMark(from, to, 'cm-lp-link')
          return
        }

        if (name === 'CodeInfo') {
          addMark(from, to, 'cm-lp-codeinfo')
          return
        }

        if (name === 'HeaderMark') {
          const parent = ref.node.parent
          if (!parent || parent.name.startsWith('SetextHeading')) return
          if (!touchesSelection(parent.from, parent.to)) hideWithSpace(from, to)
          return
        }

        if (name === 'EmphasisMark' || name === 'StrikethroughMark') {
          const parent = ref.node.parent
          if (parent && !touchesSelection(parent.from, parent.to)) addReplace(from, to)
          return
        }

        if (name === 'CodeMark') {
          const parent = ref.node.parent
          if (parent && !touchesSelection(parent.from, parent.to)) addReplace(from, to)
          return
        }

        if (name === 'LinkMark' || name === 'URL' || name === 'LinkTitle') {
          const parent = ref.node.parent
          if (parent?.name === 'Link' && !touchesSelection(parent.from, parent.to)) {
            addReplace(from, to)
          }
          return
        }

        if (name === 'QuoteMark') {
          const parent = ref.node.parent
          if (parent && !touchesSelection(parent.from, parent.to)) hideWithSpace(from, to)
          return
        }

        if (name === 'ListMark') {
          const item = ref.node.parent
          const list = item?.parent
          if (
            list?.name === 'BulletList' &&
            item &&
            /^[-*+]$/.test(doc.sliceString(from, to)) &&
            !touchesSelection(item.from, item.to)
          ) {
            addBullet(from, to)
          }
        }
      }
    })
  }

  for (const [lineFrom, classes] of lineClasses) {
    ranges.push(Decoration.line({ class: Array.from(classes).join(' ') }).range(lineFrom))
  }

  return Decoration.set(ranges, true)
}

const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || update.selectionSet) {
        this.decorations = buildDecorations(update.view)
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
)

export function livePreviewExtension(): Extension {
  return livePreviewPlugin
}
