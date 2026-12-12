import { useEffect, useMemo, useState } from 'react'
import type { AiConfigInfo, AiKeySource, AiUsageReport } from '@shared/types'
import { api } from '../../api'
import { useAiStore } from '../../stores/aiStore'
import {
  ACCENT_KEYS,
  EDITOR_FONT_SIZES,
  useUiStore,
  type AccentKey,
  type Density,
  type SettingsSection as Section,
  type ThemePref
} from '../../stores/uiStore'
import { useVaultStore } from '../../stores/vaultStore'

interface Props {
  onClose: () => void
}

const SECTIONS: { value: Section; label: string; hint: string }[] = [
  { value: 'appearance', label: '外观', hint: '主题、强调色与界面密度' },
  { value: 'editor', label: '编辑器', hint: '默认视图、字号与写作辅助' },
  { value: 'ai', label: 'AI 与模型', hint: '模型接入、密钥来源与用量' },
  { value: 'vault', label: '知识库', hint: '当前库信息与数据位置' },
  { value: 'about', label: '关于', hint: '版本、技术栈与隐私说明' }
]

const ACCENT_LABELS: Record<AccentKey, string> = {
  blue: '青蓝',
  green: '墨绿',
  clay: '赭石',
  violet: '黛紫',
  slate: '石墨'
}

const ACCENT_SWATCH: Record<AccentKey, string> = {
  blue: '#2F6690',
  green: '#2E7D5B',
  clay: '#8A5A2B',
  violet: '#6B4E9B',
  slate: '#4A5568'
}

function keySourceLabel(source: AiKeySource | null): string {
  if (source === 'process') return '环境变量'
  if (source === 'env-file') return '.env 文件'
  if (source === 'config') return 'config.json'
  return '未配置'
}

function keySourceHint(source: AiKeySource | null, info: AiConfigInfo | null): string {
  if (source === 'process') {
    return '当前 Key 来自环境变量 DEEPSEEK_API_KEY，优先级最高，会覆盖这里保存的值。'
  }
  if (source === 'env-file') {
    const files = info?.envFiles.join(' / ') ?? '.env'
    return `当前 Key 来自 ${files}，优先级高于 config.json；如需改用这里保存的 Key，请先删掉该文件里的 DEEPSEEK_API_KEY。`
  }
  if (source === 'config') {
    return `当前 Key 保存在本地配置文件：${info?.configPath ?? 'config.json'}`
  }
  return '尚未配置 API Key，AI 相关功能不可用。'
}

function Switch({
  checked,
  onChange,
  label,
  description
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description?: string
}): React.JSX.Element {
  return (
    <div className="set-field set-field-inline">
      <div className="set-field-text">
        <div className="set-field-label">{label}</div>
        {description && <div className="set-field-desc">{description}</div>}
      </div>
      <button
        type="button"
        className={`set-switch ${checked ? 'on' : ''}`}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      />
    </div>
  )
}

export function SettingsDialog({ onClose }: Props): React.JSX.Element {
  const section = useUiStore((s) => s.settingsSection)
  const setSection = useUiStore((s) => s.setSettingsSection)

  const themePref = useUiStore((s) => s.themePref)
  const setThemePref = useUiStore((s) => s.setThemePref)
  const accent = useUiStore((s) => s.accent)
  const setAccent = useUiStore((s) => s.setAccent)
  const density = useUiStore((s) => s.density)
  const setDensity = useUiStore((s) => s.setDensity)
  const editorFontSize = useUiStore((s) => s.editorFontSize)
  const setEditorFontSize = useUiStore((s) => s.setEditorFontSize)
  const viewMode = useUiStore((s) => s.viewMode)
  const setViewMode = useUiStore((s) => s.setViewMode)
  const focusMode = useUiStore((s) => s.focusMode)
  const toggleFocus = useUiStore((s) => s.toggleFocus)
  const typewriter = useUiStore((s) => s.typewriter)
  const toggleTypewriter = useUiStore((s) => s.toggleTypewriter)

  const aiStatus = useAiStore((s) => s.status)
  const aiConfigInfo = useAiStore((s) => s.configInfo)
  const [keyInput, setKeyInput] = useState('')
  const [keyError, setKeyError] = useState<string | null>(null)
  const [keyBusy, setKeyBusy] = useState(false)
  const [usage, setUsage] = useState<AiUsageReport | null>(null)

  const vaultInfo = useVaultStore((s) => s.info)

  useEffect(() => {
    void useAiStore.getState().init()
    void useAiStore.getState().loadConfigInfo()
  }, [])

  useEffect(() => {
    if (section !== 'ai') return
    let alive = true
    api.ai
      .usageReport()
      .then((report) => {
        if (alive) setUsage(report)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [section])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const active = SECTIONS.find((item) => item.value === section) ?? SECTIONS[0]

  const handleSaveKey = async (): Promise<void> => {
    const key = keyInput.trim()
    if (!key) return
    setKeyBusy(true)
    setKeyError(null)
    try {
      await useAiStore.getState().saveKey(key)
      setKeyInput('')
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : String(err))
    } finally {
      setKeyBusy(false)
    }
  }

  const handleClearKey = async (): Promise<void> => {
    setKeyBusy(true)
    setKeyError(null)
    try {
      await useAiStore.getState().clearKey()
      setKeyInput('')
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : String(err))
    } finally {
      setKeyBusy(false)
    }
  }

  const usageTotals = useMemo(() => {
    if (!usage) return null
    const tokens = usage.today.promptTokens + usage.today.completionTokens
    return {
      calls: usage.today.calls,
      tokens,
      cost: usage.today.costUsd
    }
  }, [usage])

  return (
    <div
      className="set-mask"
      role="dialog"
      aria-modal="true"
      aria-label="设置"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="set-dialog">
        <nav className="set-nav" aria-label="设置分类">
          <div className="set-nav-title">设置</div>
          {SECTIONS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={section === item.value ? 'active' : ''}
              onClick={() => setSection(item.value)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="set-main">
          <header className="set-head">
            <div>
              <h2 className="set-title">{active.label}</h2>
              <p className="set-sub">{active.hint}</p>
            </div>
            <button type="button" className="set-close" onClick={onClose} aria-label="关闭设置">
              ×
            </button>
          </header>

          <div className="set-body">
            {section === 'appearance' && (
              <>
                <div className="set-group-title">主题</div>
                <div className="set-field">
                  <div className="set-field-label">颜色主题</div>
                  <div className="set-field-desc">「跟随系统」会监听系统深浅色变化并自动切换。</div>
                  <div className="set-opts">
                    {(
                      [
                        { value: 'light', label: '浅色' },
                        { value: 'dark', label: '深色' },
                        { value: 'system', label: '跟随系统' }
                      ] as { value: ThemePref; label: string }[]
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={themePref === option.value ? 'active' : ''}
                        onClick={() => setThemePref(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="set-field">
                  <div className="set-field-label">强调色</div>
                  <div className="set-field-desc">
                    仅用于选中态、主要按钮与关键标识，占界面面积约 10%。
                  </div>
                  <div className="set-swatches">
                    {ACCENT_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        className={`set-swatch ${accent === key ? 'active' : ''}`}
                        style={{ background: ACCENT_SWATCH[key] }}
                        title={ACCENT_LABELS[key]}
                        aria-label={ACCENT_LABELS[key]}
                        onClick={() => setAccent(key)}
                      />
                    ))}
                    <span className="set-swatch-name">{ACCENT_LABELS[accent]}</span>
                  </div>
                </div>

                <div className="set-field">
                  <div className="set-field-label">界面密度</div>
                  <div className="set-field-desc">紧凑模式会压缩行高与间距，同屏可见内容更多。</div>
                  <div className="set-opts">
                    {(
                      [
                        { value: 'comfortable', label: '舒适' },
                        { value: 'compact', label: '紧凑' }
                      ] as { value: Density; label: string }[]
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={density === option.value ? 'active' : ''}
                        onClick={() => setDensity(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="set-group-title">当前取色</div>
                <div className="set-field">
                  <div className="set-swatches set-swatches-preview">
                    <span className="set-chip">
                      <span className="set-chip-dot" style={{ background: 'var(--bg)' }} />
                      背景 var(--bg)
                    </span>
                    <span className="set-chip">
                      <span className="set-chip-dot" style={{ background: 'var(--panel)' }} />
                      面板 var(--panel)
                    </span>
                    <span className="set-chip">
                      <span className="set-chip-dot" style={{ background: 'var(--accent)' }} />
                      强调 var(--accent)
                    </span>
                    <span className="set-chip">
                      <span className="set-chip-dot" style={{ background: 'var(--accent-bg)' }} />
                      强调底 var(--accent-bg)
                    </span>
                  </div>
                </div>
              </>
            )}

            {section === 'editor' && (
              <>
                <div className="set-group-title">写作</div>
                <div className="set-field">
                  <div className="set-field-label">默认视图</div>
                  <div className="set-field-desc">打开笔记时使用的初始视图，标签栏右侧也可随时切换。</div>
                  <div className="set-opts">
                    {(
                      [
                        { value: 'write', label: '写作' },
                        { value: 'split', label: '分屏预览' },
                        { value: 'source', label: '源码' }
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={viewMode === option.value ? 'active' : ''}
                        onClick={() => setViewMode(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="set-field">
                  <div className="set-field-label">正文字号</div>
                  <div className="set-field-desc">影响写作视图的字号，行高固定为 1.8 倍。</div>
                  <div className="set-opts">
                    {EDITOR_FONT_SIZES.map((size) => (
                      <button
                        key={size}
                        type="button"
                        className={editorFontSize === size ? 'active' : ''}
                        onClick={() => setEditorFontSize(size)}
                      >
                        {size} px
                      </button>
                    ))}
                  </div>
                </div>

                <div className="set-group-title">专注辅助</div>
                <Switch
                  checked={focusMode}
                  onChange={() => toggleFocus()}
                  label="专注模式"
                  description="隐藏侧栏与右侧面板，仅保留编辑区。"
                />
                <Switch
                  checked={typewriter}
                  onChange={() => toggleTypewriter()}
                  label="打字机模式"
                  description="当前行始终居中，分屏模式下不可用。"
                />
              </>
            )}

            {section === 'ai' && (
              <>
                <div className="set-group-title">模型接入</div>
                <div className="set-field">
                  <div className="set-field-label">服务商</div>
                  <div className="set-field-desc">当前仅支持 DeepSeek 兼容接口。</div>
                  <div className="set-opts">
                    <button type="button" className="active">
                      DeepSeek
                    </button>
                    <button type="button" disabled>
                      其他（未开放）
                    </button>
                  </div>
                </div>

                <div className="set-field">
                  <div className="set-field-label">API Key</div>
                  <div className="set-field-desc">
                    界面只显示来源与掩码，完整密钥仅保存在主进程可读的配置中。
                  </div>
                  <div className="set-key-row">
                    <span className="set-key-mask">
                      {aiStatus?.hasKey ? '••••••••••••••••••••' : '尚未配置'}
                    </span>
                    <span className="set-key-source">来源：{keySourceLabel(aiStatus?.keySource ?? null)}</span>
                  </div>
                  <div className="set-note">{keySourceHint(aiStatus?.keySource ?? null, aiConfigInfo)}</div>
                  <div className="set-input-row">
                    <input
                      className="set-input"
                      type="password"
                      placeholder="sk-…"
                      value={keyInput}
                      onChange={(event) => setKeyInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) void handleSaveKey()
                      }}
                    />
                    <button
                      type="button"
                      className="set-btn primary"
                      disabled={!keyInput.trim() || keyBusy}
                      onClick={() => void handleSaveKey()}
                    >
                      {keyBusy ? '保存中…' : '保存 Key'}
                    </button>
                  </div>
                  <div className="set-actions">
                    {aiStatus?.hasKey && (
                      <button type="button" className="set-btn" disabled={keyBusy} onClick={() => void handleClearKey()}>
                        清除 Key
                      </button>
                    )}
                    <button type="button" className="set-btn" onClick={() => void useAiStore.getState().openConfig()}>
                      打开配置文件
                    </button>
                  </div>
                  {keyError && <div className="set-error">{keyError}</div>}
                </div>

                <div className="set-field">
                  <div className="set-field-label">默认模型</div>
                  <div className="set-field-desc">
                    由服务端配置决定，当前为 {aiStatus?.model ?? '读取中'}。
                  </div>
                  <div className="set-opts">
                    <button type="button" className="active">
                      {aiStatus?.model ?? 'deepseek-chat'}
                    </button>
                  </div>
                </div>

                <div className="set-group-title">用量</div>
                <div className="set-field">
                  <div className="set-field-desc">今日累计</div>
                  <div className="set-usage">
                    <div className="set-usage-card">
                      <div className="set-usage-num">
                        {usageTotals ? usageTotals.tokens.toLocaleString('en-US') : '—'}
                      </div>
                      <div className="set-usage-label">Token</div>
                    </div>
                    <div className="set-usage-card">
                      <div className="set-usage-num">${usageTotals ? usageTotals.cost.toFixed(4) : '—'}</div>
                      <div className="set-usage-label">费用</div>
                    </div>
                    <div className="set-usage-card">
                      <div className="set-usage-num">{usageTotals ? usageTotals.calls : '—'}</div>
                      <div className="set-usage-label">调用次数</div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {section === 'vault' && (
              <>
                <div className="set-group-title">当前知识库</div>
                {vaultInfo ? (
                  <>
                    <div className="set-field">
                      <div className="set-field-label">标识</div>
                      <div className="set-value">{vaultInfo.name}</div>
                    </div>
                    <div className="set-field">
                      <div className="set-field-label">存放路径</div>
                      <div className="set-field-desc">
                        元数据保存在库内 .kb/vault.json，笔记本身是普通 .md 文件。
                      </div>
                      <div className="set-path">{vaultInfo.root}</div>
                    </div>
                  </>
                ) : (
                  <div className="set-field">
                    <div className="set-value muted">尚未打开知识库。</div>
                  </div>
                )}
              </>
            )}

            {section === 'about' && (
              <>
                <div className="set-group-title">应用</div>
                <div className="set-field">
                  <div className="set-kv">
                    <span>版本</span>
                    <b>0.1.0</b>
                  </div>
                  <div className="set-kv">
                    <span>技术栈</span>
                    <b>Electron 45 · React 19 · TypeScript 5.9</b>
                  </div>
                  <div className="set-kv">
                    <span>许可</span>
                    <b>MIT</b>
                  </div>
                </div>

                <div className="set-group-title">数据位置</div>
                <div className="set-field">
                  <div className="set-kv">
                    <span>笔记与索引</span>
                    <b>你选择的知识库文件夹</b>
                  </div>
                  <div className="set-kv">
                    <span>应用配置</span>
                    <b>userData/config.json</b>
                  </div>
                  <div className="set-kv">
                    <span>事件日志</span>
                    <b>&lt;库&gt;/.kb/events.jsonl</b>
                  </div>
                </div>

                <div className="set-group-title">隐私</div>
                <div className="set-field">
                  <div className="set-note">
                    无账号、无云同步、无遥测。AI 请求只发送你显式选中的笔记片段，API Key
                    只存在于本机配置文件。
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
