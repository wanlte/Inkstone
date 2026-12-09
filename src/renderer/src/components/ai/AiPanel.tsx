import { useEffect, useMemo, useState } from 'react'
import type { AiConfigInfo, AiKeySource, TreeNode } from '@shared/types'
import { useAiStore } from '../../stores/aiStore'
import { useVaultStore } from '../../stores/vaultStore'
import { ChatView } from './ChatView'
import { FeynmanView } from './FeynmanView'
import { PathView } from './PathView'
import { QuizView } from './QuizView'
import { TodayPanel } from './TodayPanel'

interface DirOption {
  path: string
  label: string
}

type StudyTab = 'today' | 'path' | 'chat'

const STUDY_TABS: { value: StudyTab; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: 'path', label: '路径' },
  { value: 'chat', label: '对话' }
]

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

function panelTitle(tab: StudyTab): string {
  return STUDY_TABS.find((item) => item.value === tab)?.label ?? ''
}

export function AiPanel(): React.JSX.Element {
  const status = useAiStore((s) => s.status)
  const configInfo = useAiStore((s) => s.configInfo)
  const scopeDir = useAiStore((s) => s.scopeDir)
  const pathLoading = useAiStore((s) => s.pathLoading)
  const pathError = useAiStore((s) => s.pathError)
  const pathData = useAiStore((s) => s.pathData)
  const restorable = useAiStore((s) => s.restorable)
  const progressError = useAiStore((s) => s.progressError)
  const quiz = useAiStore((s) => s.quiz)
  const feynman = useAiStore((s) => s.feynman)
  const reviewDue = useAiStore((s) => s.reviewDue)
  const currentNode = useAiStore((s) => s.currentNode)
  const tree = useVaultStore((s) => s.tree)
  const [tab, setTab] = useState<StudyTab>(() =>
    useAiStore.getState().currentNode ? 'chat' : 'today'
  )
  const [keyPanelOpen, setKeyPanelOpen] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    void useAiStore.getState().init()
    void useAiStore.getState().loadProgress()
    void useAiStore.getState().loadReviewQueue()
    void useAiStore.getState().loadLogStats()
  }, [])

  useEffect(() => {
    if (quiz || feynman) setTab('chat')
  }, [quiz, feynman])

  const dirOptions = useMemo(() => [{ path: '', label: '根目录' }, ...collectDirs(tree, '')], [tree])
  const hasKey = Boolean(status?.hasKey)
  const showKeyBox = status !== null && (!hasKey || keyPanelOpen)
  const statusHint = keySourceHint(status?.keySource ?? null, configInfo)

  const handleSaveKey = async (): Promise<void> => {
    const key = keyInput.trim()
    if (!key) return
    try {
      await useAiStore.getState().saveKey(key)
      setKeyInput('')
      setKeyPanelOpen(false)
      setSaveError(null)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err))
    }
  }

  const openNodeChat = (): void => setTab('chat')

  return (
    <div className="ai-panel">
      <div className="study-context">
        <div className="study-context-main">
          <label className="study-scope">
            <span>范围</span>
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
          </label>
          <button
            className={`study-key-chip ${hasKey ? 'ok' : ''}`}
            title={status?.model ? `DeepSeek 模型：${status.model}` : 'DeepSeek 配置'}
            onClick={() => setKeyPanelOpen((open) => !open)}
            disabled={!status}
          >
            <span className={`study-status-dot ${hasKey ? 'ok' : ''}`} />
            {status ? (hasKey ? '已连接' : '配置 Key') : '读取中'}
          </button>
        </div>

        {showKeyBox && (
          <div className="study-key-box">
            <div className="ai-key-title">DeepSeek API Key</div>
            <input
              className="ai-input"
              type="password"
              placeholder="sk-…"
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) void handleSaveKey()
              }}
            />
            <div className="study-key-actions">
              <button onClick={() => void handleSaveKey()} disabled={!keyInput.trim()}>
                保存
              </button>
              {hasKey && (
                <button
                  onClick={() => {
                    setKeyPanelOpen(false)
                    setKeyInput('')
                  }}
                >
                  取消
                </button>
              )}
              <button onClick={() => void useAiStore.getState().openConfig()}>配置文件</button>
            </div>
            <div className="ai-hint">
              Key 只保存在本机用户配置中，不写入知识库，也不会暴露给页面脚本。
            </div>
            {saveError && <div className="ai-error">{saveError}</div>}
          </div>
        )}

        {hasKey && !showKeyBox && (
          <details className="study-key-detail">
            <summary>Key 来源与配置</summary>
            {statusHint && <div className="ai-hint">{statusHint}</div>}
            <div className="study-key-detail-actions">
              <button
                onClick={() => {
                  setKeyInput('')
                  setKeyPanelOpen(true)
                }}
              >
                更换 Key
              </button>
              <button onClick={() => void useAiStore.getState().clearKey()}>清除 Key</button>
              <button onClick={() => void useAiStore.getState().openConfig()}>配置文件</button>
            </div>
          </details>
        )}
      </div>

      <div className="study-tabs" role="tablist" aria-label="学习面板">
        {STUDY_TABS.map((item) => (
          <button
            key={item.value}
            role="tab"
            aria-selected={tab === item.value}
            className={tab === item.value ? 'active' : ''}
            onClick={() => setTab(item.value)}
          >
            {item.label}
            {item.value === 'today' && reviewDue.length > 0 && (
              <span className="study-badge">{reviewDue.length}</span>
            )}
            {item.value === 'chat' && currentNode && <span className="study-badge">1</span>}
          </button>
        ))}
      </div>

      <div className="study-content" aria-label={panelTitle(tab)}>
        {tab === 'today' && (
          <div className="study-tab-scroll">
            <TodayPanel onOpenChat={openNodeChat} />
          </div>
        )}

        {tab === 'path' && (
          <div className="study-tab-scroll">
            <div className="study-path-actions">
              <button
                onClick={() => void useAiStore.getState().generatePath()}
                disabled={!hasKey || pathLoading}
              >
                {pathLoading ? '生成中…' : pathData ? '重新生成路径' : '生成学习路径'}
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
            <PathView onOpenChat={openNodeChat} />
          </div>
        )}

        {tab === 'chat' && (
          <div className="study-chat">
            {feynman ? (
              <div className="study-task-scroll">
                <FeynmanView />
              </div>
            ) : quiz ? (
              <div className="study-task-scroll">
                <QuizView onGoReview={() => setTab('today')} />
              </div>
            ) : (
              <ChatView />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
