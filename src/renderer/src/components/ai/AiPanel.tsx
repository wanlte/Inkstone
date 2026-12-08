import { useEffect, useMemo, useState } from 'react'
import type { AiConfigInfo, AiKeySource, TreeNode } from '@shared/types'
import { useAiStore } from '../../stores/aiStore'
import { useVaultStore } from '../../stores/vaultStore'
import { ChatView } from './ChatView'
import { FeynmanView } from './FeynmanView'
import { PathView } from './PathView'
import { QuizView } from './QuizView'
import { ReviewBar } from './ReviewBar'
import { TodayPanel } from './TodayPanel'

interface DirOption {
  path: string
  label: string
}

function collectDirs(nodes: TreeNode[], prefix: string): DirOption[] {
  const dirs: DirOption[] = []
  for (const node of nodes) {
    if (node.type !== 'dir') continue
    dirs.push({ path: node.path, label: prefix + node.name })
    dirs.push(...collectDirs(node.children, `${prefix}${node.name}/`))
  }
  return dirs
}

function keySourceHint(source: AiKeySource | null, info: AiConfigInfo | null): string | null {
  if (source === 'process') {
    return '当前 Key 来自环境变量 DEEPSEEK_API_KEY，优先级最高，会覆盖面板与配置文件中的值。'
  }
  if (source === 'env-file') {
    const files = info?.envFiles.join(' / ') ?? '.env'
    return `当前 Key 来自 ${files}，优先级高于 config.json；如需改用面板中的 Key，请先删掉该文件里的 DEEPSEEK_API_KEY。`
  }
  if (source === 'config') {
    return `当前 Key 保存在本地配置文件：${info?.configPath ?? 'config.json'}`
  }
  return null
}

export function AiPanel(): React.JSX.Element {
  const status = useAiStore((s) => s.status)
  const configInfo = useAiStore((s) => s.configInfo)
  const scopeDir = useAiStore((s) => s.scopeDir)
  const pathLoading = useAiStore((s) => s.pathLoading)
  const pathError = useAiStore((s) => s.pathError)
  const streaming = useAiStore((s) => s.streaming)
  const pathData = useAiStore((s) => s.pathData)
  const restorable = useAiStore((s) => s.restorable)
  const progressError = useAiStore((s) => s.progressError)
  const quiz = useAiStore((s) => s.quiz)
  const feynman = useAiStore((s) => s.feynman)
  const tree = useVaultStore((s) => s.tree)
  const [editingKey, setEditingKey] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    void useAiStore.getState().init()
    void useAiStore.getState().loadProgress()
    void useAiStore.getState().loadReviewQueue()
    void useAiStore.getState().loadLogStats()
  }, [])

  const dirOptions = useMemo(() => [{ path: '', label: '根目录' }, ...collectDirs(tree, '')], [tree])
  const needsKey = !status?.hasKey || editingKey
  const statusHint = keySourceHint(status?.keySource ?? null, configInfo)

  const handleSaveKey = async (): Promise<void> => {
    const key = keyInput.trim()
    if (!key) return
    try {
      await useAiStore.getState().saveKey(key)
      setKeyInput('')
      setEditingKey(false)
      setSaveError(null)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="ai-panel">
      {needsKey ? (
        <div className="ai-key-box">
          <div className="ai-key-title">配置 DeepSeek API Key</div>
          <input
            className="ai-input"
            type="password"
            placeholder="sk-…"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
          />
          <div className="ai-key-actions">
            <button onClick={() => void handleSaveKey()} disabled={!keyInput.trim()}>
              保存
            </button>
            {status?.hasKey && (
              <button
                onClick={() => {
                  setEditingKey(false)
                  setKeyInput('')
                }}
              >
                取消
              </button>
            )}
            <button onClick={() => void useAiStore.getState().openConfig()}>配置文件</button>
          </div>
          <div className="ai-hint">
            Key 只保存在本机用户配置中，不写入知识库，也不会暴露给页面脚本。也可以直接编辑{' '}
            {configInfo?.configPath ?? 'config.json'}，或在项目根目录 .env 写入 DEEPSEEK_API_KEY。
          </div>
          {saveError && <div className="ai-error">{saveError}</div>}
        </div>
      ) : (
        <>
          <div className="ai-key-row">
            <span>DeepSeek：已配置（{status?.model}）</span>
            <button onClick={() => setEditingKey(true)}>更换</button>
            <button onClick={() => void useAiStore.getState().clearKey()}>清除</button>
            <button onClick={() => void useAiStore.getState().openConfig()}>配置文件</button>
          </div>
          {statusHint && <div className="ai-hint">{statusHint}</div>}
        </>
      )}

      <div className="ai-scope-row">
        <select
          className="ai-select"
          value={scopeDir}
          onChange={(event) => useAiStore.getState().setScope(event.target.value)}
        >
          {dirOptions.map((option) => (
            <option key={option.path} value={option.path}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => void useAiStore.getState().generatePath()}
          disabled={!status?.hasKey || pathLoading || streaming}
        >
          {pathLoading ? '生成中…' : '生成学习路径'}
        </button>
      </div>
      {pathError && <div className="ai-error">{pathError}</div>}
      {restorable && !pathData && (
        <div className="ai-restore-row">
          <span>发现上次的学习进度</span>
          <button onClick={() => void useAiStore.getState().restoreProgress()}>
            恢复上次路径
          </button>
        </div>
      )}
      {progressError && <div className="ai-error">{progressError}</div>}

      <TodayPanel />
      <ReviewBar />
      <PathView />
      {feynman ? <FeynmanView /> : quiz ? <QuizView /> : <ChatView />}
    </div>
  )
}
