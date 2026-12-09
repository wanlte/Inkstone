import { useEffect, useState } from 'react'
import type { VaultInfo, VaultRecent } from '@shared/types'
import { api } from '../../api'
import { useVaultStore } from '../../stores/vaultStore'

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function VaultTable({
  recent,
  activeRoot,
  onPick
}: {
  recent: VaultRecent[]
  activeRoot?: string
  onPick?: (root: string) => void
}): React.JSX.Element {
  if (recent.length === 0) {
    return <div className="panel-empty">还没有知识库记录</div>
  }
  return (
    <table className="vault-table">
      <thead>
        <tr>
          <th>名称</th>
          <th>备注</th>
          <th>路径</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {recent.map((item) => (
          <tr key={item.root} className={item.root === activeRoot ? 'active' : ''}>
            <td title={item.name}>
              {item.name}
              {!item.exists ? '（路径不存在）' : ''}
            </td>
            <td title={item.remark ?? ''}>{item.remark || '—'}</td>
            <td className="vault-table-path" title={item.root}>
              {item.root}
            </td>
            <td>
              {onPick && (
                <button
                  className="chip-btn"
                  disabled={!item.exists || item.root === activeRoot}
                  onClick={() => onPick(item.root)}
                >
                  {item.root === activeRoot ? '当前' : '切换'}
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface NewVaultProps {
  onClose: () => void
  onCreated: (root: string) => void
}

const STEP_TITLES = ['第 1 步 / 共 4 步：知识库名称', '第 2 步：一句话备注', '第 3 步：介绍', '第 4 步：存放路径']

export function NewVaultDialog({ onClose, onCreated }: NewVaultProps): React.JSX.Element {
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [remark, setRemark] = useState('')
  const [intro, setIntro] = useState('')
  const [dir, setDir] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const next = (): void => {
    if (step === 0 && !name.trim()) {
      setError('请填写知识库名称')
      return
    }
    setError(null)
    setStep((current) => Math.min(current + 1, 3))
  }

  const pickDir = async (): Promise<void> => {
    try {
      const picked = await api.vault.pickDir()
      if (picked) setDir(picked)
    } catch (err) {
      setError(errorText(err))
    }
  }

  const create = async (): Promise<void> => {
    if (!dir.trim()) {
      setError('请填写存放路径')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const root = await api.vault.create({
        dir: dir.trim(),
        meta: { name: name.trim(), remark: remark.trim(), intro: intro.trim() }
      })
      onCreated(root)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const enter = (event: React.KeyboardEvent): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      if (step < 3) next()
    }
  }

  return (
    <div className="capture-mask">
      <div className="capture-card vault-dialog" role="dialog" aria-modal="true">
        <div className="ai-key-title">新建知识库</div>
        <div className="op-path">{STEP_TITLES[step]}</div>
        {step === 0 && (
          <input
            className="ai-input"
            autoFocus
            placeholder="例如：408 考研笔记"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={enter}
          />
        )}
        {step === 1 && (
          <input
            className="ai-input"
            autoFocus
            placeholder="一句话说明这个库用来做什么（可留空）"
            value={remark}
            onChange={(event) => setRemark(event.target.value)}
            onKeyDown={enter}
          />
        )}
        {step === 2 && (
          <textarea
            className="ai-input ai-textarea"
            rows={4}
            autoFocus
            placeholder="介绍这个库的内容范围（可留空）"
            value={intro}
            onChange={(event) => setIntro(event.target.value)}
          />
        )}
        {step === 3 && (
          <>
            <div className="vault-path-row">
              <input
                className="ai-input"
                autoFocus
                placeholder="输入或选择文件夹绝对路径"
                value={dir}
                onChange={(event) => setDir(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) void create()
                }}
              />
              <button onClick={() => void pickDir()} disabled={saving}>
                浏览…
              </button>
            </div>
            <div className="op-hint">
              路径不存在时会自动新建该文件夹；已存在但不是知识库且非空的文件夹会被拒绝。
            </div>
          </>
        )}
        {error && <div className="ai-error">{error}</div>}
        <div className="capture-actions">
          <button onClick={onClose} disabled={saving}>
            取消
          </button>
          {step > 0 && (
            <button onClick={() => setStep((current) => current - 1)} disabled={saving}>
              上一步
            </button>
          )}
          {step < 3 ? (
            <button onClick={next} disabled={saving}>
              下一步
            </button>
          ) : (
            <button onClick={() => void create()} disabled={saving}>
              {saving ? '创建中…' : '创建知识库'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

interface InfoProps {
  info: VaultInfo
  onClose: () => void
}

export function VaultInfoDialog({ info, onClose }: InfoProps): React.JSX.Element {
  const [name, setName] = useState(info.name)
  const [remark, setRemark] = useState('')
  const [intro, setIntro] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api.vault
      .recent()
      .then((list) => {
        if (!alive) return
        const current = list.find((item) => item.root === info.root)
        if (current) {
          setName(current.name)
          setRemark(current.remark ?? '')
          setIntro(current.intro ?? '')
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [info.root])

  const save = async (): Promise<void> => {
    if (!name.trim()) {
      setError('请填写知识库名称')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await api.vault.updateMeta({
        name: name.trim(),
        remark: remark.trim(),
        intro: intro.trim()
      })
      useVaultStore.setState({ info: updated })
      void useVaultStore.getState().loadRecent()
      onClose()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="capture-mask">
      <div className="capture-card vault-dialog" role="dialog" aria-modal="true">
        <div className="ai-key-title">当前知识库信息</div>
        <div className="op-path">路径：{info.root}</div>
        <input
          className="ai-input"
          placeholder="知识库名称"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          className="ai-input"
          placeholder="备注"
          value={remark}
          onChange={(event) => setRemark(event.target.value)}
        />
        <textarea
          className="ai-input ai-textarea"
          rows={4}
          placeholder="介绍"
          value={intro}
          onChange={(event) => setIntro(event.target.value)}
        />
        {error && <div className="ai-error">{error}</div>}
        <div className="capture-actions">
          <button onClick={onClose} disabled={saving}>
            取消
          </button>
          <button onClick={() => void save()} disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface PickerProps {
  recent: VaultRecent[]
  onPick: (root: string) => void
  onOpenFolder: () => void
  onNew: () => void
  onClose: () => void
}

export function VaultPickerDialog({
  recent,
  onPick,
  onOpenFolder,
  onNew,
  onClose
}: PickerProps): React.JSX.Element {
  return (
    <div className="capture-mask">
      <div className="capture-card vault-picker-card" role="dialog" aria-modal="true">
        <div className="ai-key-title">选择知识库</div>
        <div className="op-hint">启动时会自动恢复上次打开的知识库，也可以手动切换。</div>
        <VaultTable recent={recent} onPick={onPick} />
        <div className="capture-actions">
          <button onClick={onClose}>稍后再说</button>
          <button onClick={onOpenFolder}>打开其他文件夹…</button>
          <button onClick={onNew}>新建知识库…</button>
        </div>
      </div>
    </div>
  )
}
