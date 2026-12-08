import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

export function typewriterExtension(): Extension {
  return [
    EditorView.editorAttributes.of({ class: 'cm-typewriter' }),
    EditorView.updateListener.of((update) => {
      if (!update.selectionSet && !update.docChanged) return
      const head = update.state.selection.main.head
      update.view.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) })
    })
  ]
}
