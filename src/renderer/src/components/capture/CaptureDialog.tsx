import { useEffect, useState } from 'react'
import { formatTimestamp } from '@shared/learning-log'
import { buildCaptureNote, captureRel, sanitizeNoteTitle } from '@shared/capture'
import { applyTemplate, templateVars } from '@shared/template'
import type { TemplateInfo } from '@shared/types'
import { api } from '../../api'
import { refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'

interface Props {
  onClose: () => void
}

export function CaptureDialog({ onClose }: Props): React.JSX.Element {
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [templates, setTemplates] = useState<TemplateInfo[]>([])
  const [templatePath, setTemplatePath] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    navigator.clipboard
      .readText()
      .then((value) => {
        if (!value.trim()) return
        setText((prev) => (prev ? prev : value))
      })
      .catch(() => undefined)
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    api.templates
      .list()
      .then((list) => {
        if (alive) setTemplates(list)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const handleSave = async (): Promise<void> => {
    const body = text.trim()
    if (!body) {
      setError('摘录内容不能为空')
      return
    }
    const finalTitle = sanitizeNoteTitle(title.trim() || body)
    const rel = captureRel('', finalTitle)
    const timestamp = formatTimestamp()
    setSaving(true)
    setError(null)
    try {
      let note = buildCaptureNote(finalTitle, body, timestamp)
      if (templatePath) {
        const template = templates.find((item) => item.path === templatePath)
        if (template) {
          const data = await api.file.read(template.path)
          const skeleton = applyTemplate(data.content, templateVars(finalTitle)).replace(
            /\s+$/,
            ''
          )
          note = `${skeleton}\n\n> 摘录时间：${timestamp}\n\n${body}\n`
        }
      }
      await api.file.create(rel, note)
      void useVaultStore.getState().refreshTree()
      void refreshTitles()
      await useDocStore.getState().openFile(rel)
      onClose()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="capture-mask" onClick={onClose}>
      <div className="capture-card" onClick={(event) => event.stopPropagation()}>
        <div className="ai-key-title">快速摘录到新笔记</div>
        <input
          className="ai-input"
          placeholder="标题（默认取首行）"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <select
          className="ai-input"
          value={templatePath}
          onChange={(event) => setTemplatePath(event.target.value)}
        >
          <option value="">不使用模板</option>
          {templates.map((template) => (
            <option key={template.path} value={template.path}>
              {template.name}
            </option>
          ))}
        </select>
        {templates.length === 0 && (
          <div className="op-hint">在「模板」文件夹放入 .md 后，可在这里选择骨架。</div>
        )}
        <textarea
          className="ai-input ai-textarea"
          rows={8}
          placeholder="粘贴或输入要摘录的内容"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {error && <div className="ai-error">{error}</div>}
        <div className="capture-actions">
          <button onClick={onClose}>取消</button>
          <button onClick={() => void handleSave()} disabled={saving || !text.trim()}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}
