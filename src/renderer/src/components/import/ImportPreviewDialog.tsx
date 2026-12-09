import { useMemo, useState } from 'react'
import { sanitizeFileStem } from '@shared/file-name'
import { buildNoteTemplate } from '@shared/note-template'
import type { ImportPreview, TreeNode } from '@shared/types'
import { api } from '../../api'
import { todayString } from '../../lib/today'
import { refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'

interface Props {
  onClose: () => void
}

function collectDirs(nodes: TreeNode[]): string[] {
  const dirs: string[] = []
  const walk = (list: TreeNode[]): void => {
    for (const node of list) {
      if (node.type !== 'dir') continue
      if (node.path === '.archive' || node.path.startsWith('.archive/')) continue
      dirs.push(node.path)
      walk(node.children)
    }
  }
  walk(nodes)
  return dirs
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function ImportPreviewDialog({ onClose }: Props): React.JSX.Element {
  const tree = useVaultStore((s) => s.tree)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [name, setName] = useState('')
  const [targetDir, setTargetDir] = useState('')
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirs = useMemo(() => collectDirs(tree), [tree])

  const pick = async (): Promise<void> => {
    setPicking(true)
    setError(null)
    try {
      const result = await api.import.pick()
      if (!result) return
      setPreview(result)
      setName(result.name)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setPicking(false)
    }
  }

  const save = async (): Promise<void> => {
    if (!preview) return
    const stem = sanitizeFileStem(name, '')
    if (!stem) {
      setError('名称不能为空')
      return
    }
    const rel = targetDir ? `${targetDir}/${stem}.md` : `${stem}.md`
    setSaving(true)
    setError(null)
    try {
      const content = buildNoteTemplate({
        name: stem,
        intro: preview.intro,
        source: preview.sourcePath,
        date: todayString(),
        body: preview.content
      })
      await api.file.create(rel, content)
      await api.events.append({
        type: 'import',
        input: preview.sourcePath,
        output: rel,
        sources: [rel]
      })
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
      await useDocStore.getState().openFile(rel)
      onClose()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="capture-mask">
      <div className="capture-card import-card" role="dialog" aria-modal="true">
        <div className="ai-key-title">从本地文件导入</div>
        <div className="op-hint">
          只读取源文件，不会移动、修改或删除它。导入后成为知识库里的新笔记。
        </div>
        <button onClick={() => void pick()} disabled={picking || saving}>
          {picking ? '选择中…' : preview ? '重新选择文件…' : '选择文件…'}
        </button>
        {preview && (
          <>
            <div className="op-path">来源：{preview.sourcePath}</div>
            <input
              className="ai-input"
              placeholder="笔记名称"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="op-path">介绍（源文件首段，自动识别）</div>
            <div className="import-intro">{preview.intro || '（源文件没有可识别的首段）'}</div>
            <select
              className="ai-input"
              value={targetDir}
              onChange={(event) => setTargetDir(event.target.value)}
            >
              <option value="">知识库根目录</option>
              {dirs.map((dir) => (
                <option key={dir} value={dir}>
                  {dir}
                </option>
              ))}
            </select>
            <div className="op-path">内容预览</div>
            <pre className="import-preview">{preview.content}</pre>
          </>
        )}
        {error && <div className="ai-error">{error}</div>}
        <div className="capture-actions">
          <button onClick={onClose} disabled={saving}>
            取消
          </button>
          <button onClick={() => void save()} disabled={!preview || saving}>
            {saving ? '导入中…' : '导入为新笔记'}
          </button>
        </div>
      </div>
    </div>
  )
}
