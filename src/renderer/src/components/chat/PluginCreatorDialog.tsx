import { useState } from 'react'
import { buildPluginMarkdown } from '@shared/plugin-markdown'
import type { PluginTestResult } from '@shared/types'
import { useAiStore } from '../../stores/aiStore'
import { useDocStore } from '../../stores/docStore'
import { usePluginStore } from '../../stores/pluginStore'

interface CreatorForm {
  name: string
  scene: string
  inputFields: string
  expectedOutput: string
  triggers: string
}

const EMPTY_FORM: CreatorForm = {
  name: '',
  scene: '',
  inputFields: '',
  expectedOutput: '',
  triggers: ''
}

function splitList(value: string): string[] {
  return value
    .split(/[,，、;；]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function PluginCreatorDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const hasKey = useAiStore((s) => s.status?.hasKey ?? false)
  const [form, setForm] = useState<CreatorForm>(EMPTY_FORM)
  const [markdown, setMarkdown] = useState('')
  const [manualPrompt, setManualPrompt] = useState('')
  const [manualTemplate, setManualTemplate] = useState('')
  const [busy, setBusy] = useState<'' | 'draft' | 'create' | 'test'>('')
  const [error, setError] = useState<string | null>(null)
  const [createdSlug, setCreatedSlug] = useState<string | null>(null)
  const [testInput, setTestInput] = useState('')
  const [testResult, setTestResult] = useState<PluginTestResult | null>(null)

  const field = (key: keyof CreatorForm) => ({
    value: form[key],
    disabled: createdSlug !== null,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: event.target.value }))
  })

  const requireBase = (): boolean => {
    if (!form.name.trim() || !form.expectedOutput.trim() || !form.triggers.trim()) {
      setError('请至少填写插件名称、期望输出和触发词')
      return false
    }
    return true
  }

  const generate = async (): Promise<void> => {
    if (!requireBase()) return
    setBusy('draft')
    setError(null)
    try {
      const result = await usePluginStore.getState().draft({
        name: form.name.trim(),
        scene: form.scene.trim(),
        inputFields: form.inputFields.trim(),
        expectedOutput: form.expectedOutput.trim(),
        triggers: form.triggers.trim()
      })
      setMarkdown(result.markdown)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy('')
    }
  }

  const buildManually = (): void => {
    if (!requireBase()) return
    if (!manualPrompt.trim()) {
      setError('请填写系统提示词')
      return
    }
    setError(null)
    setMarkdown(
      buildPluginMarkdown(
        {
          name: form.name.trim(),
          intro: form.scene.trim(),
          version: '0.1.0',
          triggers: splitList(form.triggers),
          inputFields: splitList(form.inputFields),
          depends: []
        },
        manualPrompt,
        manualTemplate
      )
    )
  }

  const create = async (): Promise<void> => {
    if (!markdown.trim()) {
      setError('请先生成插件定义')
      return
    }
    setBusy('create')
    setError(null)
    try {
      const summary = await usePluginStore.getState().create(markdown)
      setCreatedSlug(summary.slug)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy('')
    }
  }

  const testRun = async (): Promise<void> => {
    if (!createdSlug || !testInput.trim()) return
    setBusy('test')
    setError(null)
    try {
      setTestResult(
        await usePluginStore.getState().testRun({ slug: createdSlug, input: testInput.trim() })
      )
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="capture-mask" onClick={onClose}>
      <div
        className="capture-card plugin-creator-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ai-key-title">新建插件</div>

        <div className="plugin-creator-grid">
          <label>
            <span>插件名称（也是目录名）</span>
            <input className="ai-input" placeholder="例如：面试训练" {...field('name')} />
          </label>
          <label>
            <span>面向场景</span>
            <input className="ai-input" placeholder="例如：模拟面试官，按知识点追问" {...field('scene')} />
          </label>
          <label>
            <span>输入字段（逗号分隔）</span>
            <input className="ai-input" placeholder="例如：问题，我的回答" {...field('inputFields')} />
          </label>
          <label>
            <span>期望输出</span>
            <input className="ai-input" placeholder="例如：评分与追问" {...field('expectedOutput')} />
          </label>
          <label>
            <span>触发词（逗号分隔）</span>
            <input className="ai-input" placeholder="例如：面试，模拟面试" {...field('triggers')} />
          </label>
        </div>

        {hasKey ? (
          <div className="capture-actions">
            <button className="ai-page-btn" onClick={() => void generate()} disabled={busy !== ''}>
              {busy === 'draft' ? '正在生成…' : 'AI 生成插件定义'}
            </button>
          </div>
        ) : (
          <>
            <div className="op-hint">
              未配置 DeepSeek API Key，可手填系统提示词与输出模板，本地生成插件定义。
            </div>
            <textarea
              className="ai-input ai-textarea"
              placeholder="系统提示词：说明插件任务、只依据本地笔记作答、引用格式 [[笔记路径]]"
              value={manualPrompt}
              disabled={createdSlug !== null}
              onChange={(event) => setManualPrompt(event.target.value)}
            />
            <textarea
              className="ai-input ai-textarea"
              placeholder="输出模板（可选）：例如 ## 评分 / ## 追问"
              value={manualTemplate}
              disabled={createdSlug !== null}
              onChange={(event) => setManualTemplate(event.target.value)}
            />
            <div className="capture-actions">
              <button className="ai-page-btn" onClick={buildManually} disabled={createdSlug !== null}>
                生成定义预览
              </button>
            </div>
          </>
        )}

        {markdown && (
          <>
            <div className="op-hint">插件定义预览（可直接修改后再创建）</div>
            <textarea
              className="ai-input ai-textarea plugin-md-preview"
              value={markdown}
              disabled={createdSlug !== null}
              onChange={(event) => setMarkdown(event.target.value)}
            />
          </>
        )}

        {error && <div className="ai-error">{error}</div>}

        {createdSlug && (
          <>
            <div className="op-hint">
              已创建插件「{createdSlug}」，目录为 plugins/{createdSlug}/plugin.md，可以试运行。
            </div>
            <div className="plugin-test-block">
              <div className="op-hint">试运行（会写入一条 plugin 事件）</div>
              <textarea
                className="ai-input ai-textarea"
                placeholder="输入一段试运行内容，例如：问我一个关于闭包的问题"
                value={testInput}
                onChange={(event) => setTestInput(event.target.value)}
              />
              <div className="capture-actions">
                <button
                  className="ai-page-btn"
                  onClick={() => void testRun()}
                  disabled={busy !== '' || !testInput.trim()}
                >
                  {busy === 'test' ? '正在运行…' : '试运行'}
                </button>
              </div>
              {testResult && (
                <div className="plugin-test-result">
                  <pre className="plugin-test-reply">{testResult.reply || '（AI 没有返回内容）'}</pre>
                  {testResult.sources.length > 0 && (
                    <div className="ai-sources">
                      {testResult.sources.map((rel) => (
                        <button
                          key={rel}
                          className="ai-source-chip"
                          title={rel}
                          onClick={() => void useDocStore.getState().openFile(rel)}
                        >
                          {rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        <div className="capture-actions">
          <button onClick={onClose}>关闭</button>
          {!createdSlug && (
            <button
              className="ai-page-btn"
              onClick={() => void create()}
              disabled={busy !== '' || !markdown.trim()}
            >
              {busy === 'create' ? '正在创建…' : '创建插件'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
