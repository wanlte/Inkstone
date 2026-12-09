import { useMemo, useState } from 'react'
import MarkdownIt from 'markdown-it'
import type { AiSynthesisResult } from '@shared/types'
import { sanitizeFileStem } from '@shared/file-name'
import { buildNoteTemplate } from '@shared/note-template'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { todayString } from '../../lib/today'

const md = new MarkdownIt({ html: false, linkify: false, breaks: false })

interface Props {
  result: AiSynthesisResult
  dir: string
  onClose: () => void
}

export function SynthesisDialog({ result, dir, onClose }: Props): React.JSX.Element {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const html = useMemo(() => md.render(result.content), [result.content])

  const save = async (): Promise<void> => {
    setSaving(true)
    setError('')
    try {
      const stem = sanitizeFileStem(result.title, 'AI 综述')
      const titles = await api.links.titles()
      const used = new Set(titles.map((entry) => entry.path.toLowerCase()))
      let rel = dir ? `${dir}/${stem}.md` : `${stem}.md`
      let index = 2
      while (used.has(rel.toLowerCase())) {
        rel = dir ? `${dir}/${stem}-${index}.md` : `${stem}-${index}.md`
        index += 1
      }
      const note = buildNoteTemplate({
        name: result.title,
        source: result.citedSources.join('、'),
        date: todayString(),
        body: result.content
      })
      await api.file.create(rel, note)
      onClose()
      await useDocStore.getState().openFile(rel)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="capture-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="capture-card synthesis-card" role="dialog" aria-modal="true">
        <div className="synthesis-head">
          <strong>{result.title}</strong>
          <span>
            基于 {result.noteCount} 篇，引用 {result.citedSources.length} 篇，未引用段落{' '}
            {result.uncitedParagraphs}
          </span>
        </div>
        <div className="synthesis-preview-wrap">
          <article
            className="markdown-body synthesis-preview"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
        {error && <div className="ai-error">{error}</div>}
        <div className="capture-actions">
          <button onClick={onClose} disabled={saving}>
            取消
          </button>
          <button onClick={() => void save()} disabled={saving}>
            {saving ? '保存中…' : '存为笔记并打开'}
          </button>
        </div>
      </div>
    </div>
  )
}
