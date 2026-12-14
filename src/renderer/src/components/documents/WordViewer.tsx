import { useEffect, useRef, useState } from 'react'
import mammoth from 'mammoth'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { runTool } from '../../lib/tools/runner'
import { wordAnchorBridge } from '../../lib/toc/toc-bridge'
import { injectHeadingIds } from '../../lib/toc/toc-markdown-it'
import { markdownToDocx } from '../../lib/docx-export'
import { htmlToMarkdown } from '@shared/html-to-md'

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

type Mode = 'preview' | 'edit'

export function WordViewer({ data, docKey }: Props): React.JSX.Element {
  const [html, setHtml] = useState<string | null>(null)
  const [markdown, setMarkdown] = useState('')
  const [savedMarkdown, setSavedMarkdown] = useState('')
  const [mode, setMode] = useState<Mode>('preview')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const name = useDocStore.getState().path?.split('/').pop() ?? ''
  const frameRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    let alive = true
    setError(null)
    setMode('preview')

    void mammoth
      .convertToHtml({ arrayBuffer: data.slice(0) })
      .then((result) => {
        if (!alive) return
        setHtml(HTML_SHELL(injectHeadingIds(result.value)))
        const md = htmlToMarkdown(result.value)
        setMarkdown(md)
        setSavedMarkdown(md)
      })
      .catch((err: unknown) => {
        if (alive) setError(`Word 解析失败：${err instanceof Error ? err.message : String(err)}`)
      })

    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const startEdit = (): void => {
    setError(null)
    setMode('edit')
  }

  const cancelEdit = (): void => {
    setError(null)
    setMarkdown(savedMarkdown)
    setMode('preview')
  }

  const saveWord = async (): Promise<void> => {
    const rel = useDocStore.getState().path
    if (!rel) return
    setSaving(true)
    setError(null)
    try {
      const docx = await markdownToDocx(markdown)
      await api.file.backup(rel)
      const result = await useDocStore.getState().saveBinaryDoc(rel, docx)
      if (!result.ok) {
        setError(`保存失败：${result.error ?? '未知错误'}`)
        return
      }
      setSavedMarkdown(markdown)
      setMode('preview')
    } catch (err) {
      setError(`保存失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSaving(false)
    }
  }

  const toNote = (): void => {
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
  }

  return (
    <div className="doc-viewer word-viewer">
      <div className="doc-toolbar">
        <span className="doc-toolbar-name" title={name}>
          {name}
        </span>
        <span className="spacer" />
        {mode === 'edit' ? (
          <>
            <span className="doc-toolbar-hint">编辑正文 · 保存后重新生成 .docx</span>
            <button
              className="doc-tool-btn doc-tool-btn-text"
              title="按当前 Markdown 重新生成 .docx 并覆盖当前文件"
              disabled={saving}
              onClick={() => void saveWord()}
            >
              {saving ? '正在保存…' : '保存为 Word'}
            </button>
            <button className="doc-tool-btn doc-tool-btn-text" disabled={saving} onClick={cancelEdit}>
              取消
            </button>
          </>
        ) : (
          <>
            <span className="doc-toolbar-hint">Word 文档 · 可编辑</span>
            <button
              className="doc-tool-btn doc-tool-btn-text"
              title="编辑正文（Markdown），保存后直接更新 .docx"
              disabled={html === null}
              onClick={startEdit}
            >
              编辑
            </button>
            <button
              className="doc-tool-btn doc-tool-btn-text"
              title="抽取正文为 md 笔记（与右键工具一致）"
              disabled={!name}
              onClick={toNote}
            >
              转为笔记
            </button>
          </>
        )}
      </div>
      <div className="doc-frame-area">
        {error && <div className="doc-error">{error}</div>}
        {mode === 'edit' ? (
          <div className="word-edit-pane">
            <div className="word-edit-note">
              保存后会按 Markdown 重新生成 .docx 并覆盖当前文件（保存前自动备份到 .archive）。标题、段落、列表、表格文字、粗斜体等基础格式会保留；复杂排版、图片、批注会丢失。
            </div>
            <textarea
              className="word-edit-textarea"
              aria-label="Word 文档正文（Markdown）"
              value={markdown}
              onChange={(event) => setMarkdown(event.target.value)}
              spellCheck={false}
              autoFocus
            />
          </div>
        ) : (
          <>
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
          </>
        )}
      </div>
    </div>
  )
}
