import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { html } from '@codemirror/lang-html'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useDocStore } from '../../stores/docStore'
import { openTocAndGenerate, openTocDrawer } from '../../lib/toc/toc-actions'
import { tocMenuItems } from '../../lib/toc/toc-entry'

type HtmlViewMode = 'preview' | 'source'

const PREVIEW_DEBOUNCE_MS = 300

const sourceTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '13.5px' },
  '.cm-scroller': {
    fontFamily: 'ui-monospace, "Cascadia Code", Consolas, monospace',
    lineHeight: '1.6'
  },
  '.cm-content': { padding: '16px 0' },
  '&.cm-focused': { outline: 'none' }
})

interface SourceEditorProps {
  initialText: string
  onChange: (text: string) => void
}

// 打开文件或外部重载时通过外层 key 重挂载，effect 只在挂载时初始化
function HtmlSourceEditor({ initialText, onChange }: SourceEditorProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const view = new EditorView({
      state: EditorState.create({
        doc: initialText,
        extensions: [
          basicSetup,
          html(),
          EditorView.lineWrapping,
          sourceTheme,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChange(update.state.doc.toString())
          })
        ]
      }),
      parent: hostRef.current as HTMLDivElement
    })
    return () => view.destroy()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div className="editor-host" ref={hostRef} />
}

export function HtmlFilePane(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const content = useDocStore((s) => s.content)
  const externalRev = useDocStore((s) => s.externalRev)
  const [mode, setMode] = useState<HtmlViewMode>('preview')
  const [previewHtml, setPreviewHtml] = useState(content)
  const [refreshRev, setRefreshRev] = useState(0)
  const [tocMenu, setTocMenu] = useState<{ x: number; y: number } | null>(null)

  // 预览跟随缓冲内容（含未保存修改），防抖避免输入过程中频繁重载页面
  useEffect(() => {
    const timer = setTimeout(() => setPreviewHtml(content), PREVIEW_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [content])

  // 切换到别的文件时回到预览态
  useEffect(() => {
    setMode('preview')
    setPreviewHtml(useDocStore.getState().content)
  }, [path])

  if (!path) return <div className="html-pane" />

  const name = path.slice(path.lastIndexOf('/') + 1)

  return (
    <div
      className="html-pane"
      onContextMenu={(event) => {
        event.preventDefault()
        setTocMenu({ x: event.clientX, y: event.clientY })
      }}
    >
      <div className="html-pane-toolbar">
        <span className="html-pane-name" title={path}>
          {name}
        </span>
        <div className="html-mode-switch">
          <button className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}>
            预览
          </button>
          <button className={mode === 'source' ? 'active' : ''} onClick={() => setMode('source')}>
            源码
          </button>
        </div>
        {mode === 'preview' && (
          <button
            className="html-refresh-btn"
            title="用当前内容重新加载页面"
            onClick={() => {
              setPreviewHtml(useDocStore.getState().content)
              setRefreshRev((rev) => rev + 1)
            }}
          >
            刷新
          </button>
        )}
        <span className="spacer" />
        <span className="html-pane-hint">
          {mode === 'preview'
            ? '页面脚本在沙箱中运行，仅支持内联或外网资源'
            : '编辑源码后自动保存，切回预览查看效果'}
        </span>
      </div>
      {mode === 'preview' ? (
        <iframe
          key={`${path}:${refreshRev}`}
          className="html-preview-frame"
          title={`预览 ${name}`}
          sandbox="allow-scripts"
          srcDoc={previewHtml}
        />
      ) : (
        <HtmlSourceEditor
          key={`${path}:${externalRev}`}
          initialText={content}
          onChange={(text) => useDocStore.getState().onEditorChange(text)}
        />
      )}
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