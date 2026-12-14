import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { markdown } from '@codemirror/lang-markdown'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import { useVaultStore } from '../../stores/vaultStore'
import { registerEditorView } from '../../lib/editor-bridge'
import { openTocAndGenerate, openTocDrawer } from '../../lib/toc/toc-actions'
import { tocMenuItems } from '../../lib/toc/toc-entry'
import { getEditorPosition, setEditorPosition } from '../../lib/editor-positions'
import { focusModeExtension } from './focus-mode'
import { formatKeymap } from './format-commands'
import { FormatToolbar } from './FormatToolbar'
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
    formatKeymap(),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange(update.state.doc.toString())
    })
  ]
}

interface EditorProps extends EditorOptions {
  positionKey: string
  initialText: string
  onChange: (text: string) => void
}

// 打开文件或外部重载时通过外层 key 重挂载，effect 只需在挂载时初始化一次
function Editor({ positionKey, initialText, onChange, ...options }: EditorProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)

  useLayoutEffect(() => {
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
    } else {
      const saved = getEditorPosition(positionKey)
      if (saved) {
        const max = view.state.doc.length
        const anchor = Math.min(Math.max(saved.anchor, 0), max)
        const head = Math.min(Math.max(saved.head, 0), max)
        view.dispatch({ selection: { anchor, head } })
        // CodeMirror 在挂载后的测量阶段会把选区滚入视野，等它结束后再恢复滚动位置
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            view.scrollDOM.scrollTop = Math.max(saved.scrollTop, 0)
          })
        })
      }
    }

    return () => {
      setEditorPosition(positionKey, {
        anchor: view.state.selection.main.anchor,
        head: view.state.selection.main.head,
        scrollTop: view.scrollDOM.scrollTop
      })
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
  const vaultRoot = useVaultStore((s) => s.info?.root) ?? ''
  const [tocMenu, setTocMenu] = useState<{ x: number; y: number } | null>(null)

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
    <div
      className="editor-pane"
      data-mode={viewMode}
      onContextMenu={(event) => {
        if (!(event.target as HTMLElement).closest('.cm-editor')) return
        event.preventDefault()
        setTocMenu({ x: event.clientX, y: event.clientY })
      }}
    >
      <FormatToolbar />
      <Editor
        key={`${path}:${externalRev}`}
        positionKey={`${vaultRoot}\u0000${path}`}
        initialText={content}
        onChange={(text) => useDocStore.getState().onEditorChange(text)}
        {...options}
      />
      {tocMenu && (
        <div
          className="editor-toc-menu"
          role="menu"
          style={{ left: Math.min(tocMenu.x, window.innerWidth - 180), top: Math.min(tocMenu.y, window.innerHeight - 100) }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {tocMenuItems().map((item) => (
            <button
              key={item.id}
              role="menuitem"
              onClick={() => {
                setTocMenu(null)
                if (item.id === 'open') openTocDrawer()
                else openTocAndGenerate()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
