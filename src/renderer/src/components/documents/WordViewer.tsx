import { useEffect, useRef, useState } from 'react'
import mammoth from 'mammoth'
import { useDocStore } from '../../stores/docStore'
import { runTool } from '../../lib/tools/runner'
import { wordAnchorBridge } from '../../lib/toc/toc-bridge'
import { injectHeadingIds } from '../../lib/toc/toc-markdown-it'

interface Props {
  data: ArrayBuffer
  docKey: string
}

const HTML_SHELL = (body: string): string => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px 40px 64px;
    font-family: system-ui, "Segoe UI", "Microsoft YaHei", sans-serif;
    font-size: 15px; line-height: 1.8; color: #1F242B; background: #fff;
  }
  h1, h2, h3, h4 { line-height: 1.35; margin: 1.5em 0 0.6em; }
  h1 { font-size: 26px; } h2 { font-size: 21px; } h3 { font-size: 17px; }
  p { margin: 0 0 1em; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  td, th { border: 1px solid #D8DEE5; padding: 6px 10px; text-align: left; }
  th { background: #F5F7F9; font-weight: 600; }
  img { max-width: 100%; height: auto; }
  a { color: #2F6690; }
  ul, ol { padding-left: 1.6em; margin: 0 0 1em; }
  blockquote { border-left: 3px solid #CBD5DE; margin: 1em 0; padding: 2px 14px; color: #5A6570; }
</style></head><body>${body}</body></html>`

export function WordViewer({ data, docKey }: Props): React.JSX.Element {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const name = useDocStore.getState().path?.split('/').pop() ?? ''
  const frameRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    let alive = true
    setError(null)

    void mammoth
      .convertToHtml({ arrayBuffer: data.slice(0) })
      .then((result) => {
        if (alive) setHtml(HTML_SHELL(injectHeadingIds(result.value)))
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err))
      })

    return () => {
      alive = false
    }
  }, [docKey])

  useEffect(
    () =>
      wordAnchorBridge.register((slug) => {
        const doc = frameRef.current?.contentDocument
        const el = doc?.querySelector(`[id="${CSS.escape(slug)}"]`)
        if (!el) return false
        el.scrollIntoView({ block: 'start' })
        return true
      }),
    []
  )

  return (
    <div className="doc-viewer word-viewer">
      <div className="doc-toolbar">
        <span className="doc-toolbar-name" title={name}>
          {name}
        </span>
        <span className="spacer" />
        <span className="doc-toolbar-hint">Word 文档 · 只读预览</span>
        <button
          className="doc-tool-btn"
          title="抽取正文为 md 笔记（与右键工具一致）"
          disabled={!name}
          onClick={() => {
            const rel = useDocStore.getState().path
            if (!rel) return
            void import('../../lib/tools/handlers')
              .then(() => runTool(name.toLowerCase().endsWith('.docx') ? 'word-to-note' : 'ppt-to-note', rel, {}))
              .then((outputs) => {
                if (outputs[0]) void useDocStore.getState().openFile(outputs[0])
              })
              .catch((err: unknown) => {
                useDocStore.setState({ lastError: `转为笔记失败：${String(err)}` })
              })
          }}
        >
          转为笔记
        </button>
      </div>
      <div className="doc-frame-area">
        {error && <div className="doc-error">Word 解析失败：{error}</div>}
        {html === null && !error && <div className="doc-loading">正在打开 Word 文档…</div>}
        {html !== null && (
          <iframe
            ref={frameRef}
            className="doc-frame"
            title={`Word 预览：${name}`}
            srcDoc={html}
            sandbox="allow-same-origin"
          />
        )}
      </div>
    </div>
  )
}
