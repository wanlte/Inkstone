import { useState } from 'react'
import { api } from '../../api'
import { refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'

interface Props {
  html: string
}

function dirOf(rel: string): string {
  return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
}

function defaultStem(html: string): string {
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i)
  const title = match?.[1]?.trim() ?? ''
  const cleaned = title.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  if (cleaned) return cleaned
  const now = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `页面-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** AI 回复中 html 代码块的沙箱预览卡片，可展开观看、放大、存为知识库文件 */
export function HtmlPreviewCard({ html }: Props): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [stem, setStem] = useState(() => defaultStem(html))
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const lineCount = html.replace(/\s+$/, '').split('\n').length

  const save = async (): Promise<void> => {
    const cleaned = stem.trim().replace(/[\\/:*?"<>|]/g, '').replace(/\.html?$/i, '')
    if (!cleaned || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const active = useDocStore.getState().path
      const dir = active ? dirOf(active) : ''
      const join = (name: string): string => (dir ? `${dir}/${name}.html` : `${name}.html`)
      let rel = join(cleaned)
      let created = null
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          created = await api.file.create(rel, html)
          break
        } catch (err) {
          const message = errorText(err)
          if (message.includes('已存在') && attempt < 19) {
            rel = join(`${cleaned}-${attempt + 1}`)
            continue
          }
          throw err
        }
      }
      if (!created) throw new Error('重名文件过多，请换一个文件名')
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
      setNotice(`已保存为 ${created.rel}`)
      setSaveOpen(false)
      await useDocStore.getState().openFile(created.rel)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="html-preview-card">
      <div className="html-preview-head">
        <button className="html-preview-toggle" onClick={() => setExpanded((open) => !open)}>
          {expanded ? '▾ 收起预览' : '▸ HTML 预览'}
        </button>
        <span className="html-preview-lines">{lineCount} 行</span>
        <span className="spacer" />
        {expanded && (
          <button className="html-preview-action" onClick={() => setZoomed(true)}>
            放大
          </button>
        )}
        <button
          className="html-preview-action"
          onClick={() => {
            setSaveOpen((open) => !open)
            setError('')
          }}
        >
          存为文件
        </button>
      </div>
      {saveOpen && (
        <div className="html-preview-save">
          <input
            type="text"
            value={stem}
            placeholder="文件名（自动加 .html）"
            onChange={(event) => setStem(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void save()
            }}
          />
          <button onClick={() => void save()} disabled={saving || !stem.trim()}>
            {saving ? '保存中…' : '保存并打开'}
          </button>
        </div>
      )}
      {notice && <div className="html-preview-notice">{notice}</div>}
      {error && <div className="html-preview-error">{error}</div>}
      {expanded && (
        <iframe
          className="html-preview-frame card"
          title="HTML 预览"
          sandbox="allow-scripts"
          srcDoc={html}
        />
      )}
      {zoomed && (
        <div className="html-preview-modal" onClick={() => setZoomed(false)}>
          <div className="html-preview-modal-body" onClick={(event) => event.stopPropagation()}>
            <div className="html-preview-modal-head">
              <span>HTML 预览（沙箱运行）</span>
              <span className="spacer" />
              <button onClick={() => setZoomed(false)}>关闭</button>
            </div>
            <iframe
              className="html-preview-frame zoomed"
              title="HTML 预览（放大）"
              sandbox="allow-scripts"
              srcDoc={html}
            />
          </div>
        </div>
      )}
    </div>
  )
}