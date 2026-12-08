import { useEffect, useRef } from 'react'
import { markdown } from '@codemirror/lang-markdown'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import { registerEditorView } from '../../lib/editor-bridge'
import { focusModeExtension } from './focus-mode'
import { livePreviewExtension } from './live-preview'
import { typewriterExtension } from './typewriter'
import { wikiLinkCompletion } from './wikilink-completion'
import { wikiLinkExtension } from './wiki-link'

const livePreviewCompartment = new Compartment()
const focusCompartment = new Compartment()
const typewriterCompartment = new Compartment()

const editorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '13.5px' },
  '.cm-scroller': {
    fontFamily: 'ui-monospace, "Cascadia Code", Consolas, monospace',
    lineHeight: '1.6'
  },
  '.cm-content': { padding: '16px 0' },
  '&.cm-focused': { outline: 'none' }
})

interface EditorOptions {
  livePreview: boolean
  focus: boolean
  typewriter: boolean
}

function createExtensions(onChange: (text: string) => void, options: EditorOptions): Extension[] {
  return [
    basicSetup,
    markdown(),
    EditorView.lineWrapping,
    editorTheme,
    livePreviewCompartment.of(options.livePreview ? livePreviewExtension() : []),
    focusCompartment.of(options.focus ? focusModeExtension() : []),
    typewriterCompartment.of(options.typewriter ? typewriterExtension() : []),
    wikiLinkCompletion(),
    wikiLinkExtension(),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange(update.state.doc.toString())
    })
  ]
}

interface EditorProps extends EditorOptions {
  initialText: string
  onChange: (text: string) => void
}

// 打开文件或外部重载时通过外层 key 重挂载，effect 只需在挂载时初始化一次
function Editor({ initialText, onChange, ...options }: EditorProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)

  useEffect(() => {
    const view = new EditorView({
      state: EditorState.create({
        doc: initialText,
        extensions: createExtensions(onChange, options)
      }),
      parent: hostRef.current as HTMLDivElement
    })
    viewRef.current = view
    registerEditorView(view)

    const revealLine = useDocStore.getState().revealLine
    if (revealLine !== null) {
      useDocStore.setState({ revealLine: null })
      const targetLine = Math.min(Math.max(revealLine, 1), view.state.doc.lines)
      const pos = view.state.doc.line(targetLine).from
      view.dispatch({
        selection: { anchor: pos },
        effects: EditorView.scrollIntoView(pos, { y: 'center' })
      })
    }

    return () => {
      viewRef.current = null
      registerEditorView(null)
      view.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: livePreviewCompartment.reconfigure(options.livePreview ? livePreviewExtension() : [])
    })
  }, [options.livePreview])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: focusCompartment.reconfigure(options.focus ? focusModeExtension() : [])
    })
  }, [options.focus])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: typewriterCompartment.reconfigure(options.typewriter ? typewriterExtension() : [])
    })
  }, [options.typewriter])

  return <div className="editor-host" ref={hostRef} />
}

export function EditorPane(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const content = useDocStore((s) => s.content)
  const externalRev = useDocStore((s) => s.externalRev)
  const viewMode = useUiStore((s) => s.viewMode)
  const focusMode = useUiStore((s) => s.focusMode)
  const typewriter = useUiStore((s) => s.typewriter)

  const options: EditorOptions = {
    livePreview: viewMode === 'write',
    focus: viewMode !== 'split' && focusMode,
    typewriter: viewMode !== 'split' && typewriter
  }

  if (!path) {
    return (
      <div className="editor-pane" data-mode={viewMode}>
        <div className="placeholder">新建或从左侧选择笔记</div>
      </div>
    )
  }

  return (
    <div className="editor-pane" data-mode={viewMode}>
      <Editor
        key={`${path}:${externalRev}`}
        initialText={content}
        onChange={(text) => useDocStore.getState().onEditorChange(text)}
        {...options}
      />
    </div>
  )
}
