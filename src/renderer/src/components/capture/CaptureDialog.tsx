import { useEffect, useState } from 'react'
import { formatTimestamp } from '@shared/learning-log'
import { buildCaptureNote, captureRel, sanitizeNoteTitle } from '@shared/capture'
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

  const handleSave = async (): Promise<void> => {
    const body = text.trim()
    if (!body) {
      setError('摘录内容不能为空')
      return
    }
    const finalTitle = sanitizeNoteTitle(title.trim() || body)
    const rel = captureRel('', finalTitle)
    setSaving(true)
    setError(null)
    try {
      const exists = await api.file
        .read(rel)
        .then(() => true)
        .catch(() => false)
      if (exists) {
        setError('同名笔记已存在，请修改标题')
        return
      }
      const result = await api.file.write(rel, buildCaptureNote(finalTitle, body, formatTimestamp()), null)
      if (result.status !== 'ok') {
        setError('保存失败，请重试')
        return
      }
      void useVaultStore.getState().refreshTree()
      void refreshTitles()
      await useDocStore.getState().openFile(rel)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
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
