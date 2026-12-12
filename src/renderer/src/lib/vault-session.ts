import type { TreeNode, VaultOpenResult, VaultSession } from '@shared/types'
import { api } from '../api'
import { useAiStore } from '../stores/aiStore'
import { useChatPageStore } from '../stores/chatPageStore'
import { useDocStore } from '../stores/docStore'
import { usePluginStore } from '../stores/pluginStore'
import { useVaultStore } from '../stores/vaultStore'
import { refreshTitles } from './titles'

const SAVE_DELAY_MS = 300

let timer: ReturnType<typeof setTimeout> | null = null
let suspended = false
let started = false
let signature = ''

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

function sessionSnapshot(): VaultSession {
  const doc = useDocStore.getState()
  return {
    tabs: doc.tabs.map((tab) => tab.path),
    active: doc.path,
    scopeDir: useAiStore.getState().scopeDir
  }
}

function currentSignature(): string {
  const session = sessionSnapshot()
  return `${session.active ?? ''}\u0000${session.scopeDir}\u0000${session.tabs.join('\u0001')}`
}

async function saveCurrent(): Promise<void> {
  const root = useVaultStore.getState().info?.root
  if (!root) return
  try {
    await api.vault.saveSession(root, sessionSnapshot())
  } catch {
    // 配置不可写时不影响编辑
  }
}

function schedule(): void {
  if (suspended) return
  clearTimer()
  timer = setTimeout(() => {
    timer = null
    void saveCurrent()
  }, SAVE_DELAY_MS)
}

export async function flushVaultSession(): Promise<void> {
  clearTimer()
  if (suspended) return
  await saveCurrent()
}

export function startVaultSessionSync(): void {
  if (started) return
  started = true
  signature = currentSignature()
  const onChange = (): void => {
    const next = currentSignature()
    if (next === signature) return
    signature = next
    schedule()
  }
  useDocStore.subscribe(onChange)
  useAiStore.subscribe(onChange)
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
      void flushVaultSession()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flushVaultSession()
    })
  }
}

function collectFilePaths(nodes: TreeNode[], into: Set<string>): Set<string> {
  for (const node of nodes) {
    if (node.type === 'file') into.add(node.path)
    else collectFilePaths(node.children, into)
  }
  return into
}

function collectDirPaths(nodes: TreeNode[], into: Set<string>): Set<string> {
  for (const node of nodes) {
    if (node.type !== 'dir') continue
    into.add(node.path)
    collectDirPaths(node.children, into)
  }
  return into
}

export async function restoreVaultSession(root: string): Promise<void> {
  suspended = true
  clearTimer()
  try {
    const session = await api.vault.getSession(root).catch(() => null)
    useDocStore.getState().closeFile()
    useAiStore.getState().resetForVault()
    useChatPageStore.getState().resetForVault()
    void useChatPageStore.getState().initSessions(root)
    usePluginStore.getState().reset()

    const files = collectFilePaths(useVaultStore.getState().tree, new Set<string>())
    if (session) {
      const tabs = session.tabs.filter((rel) => files.has(rel))
      await useDocStore.getState().restoreTabs(tabs, session.active)
      const dirs = collectDirPaths(useVaultStore.getState().tree, new Set<string>())
      useAiStore.getState().setScope(dirs.has(session.scopeDir) ? session.scopeDir : '')
    } else {
      useAiStore.getState().setScope('')
    }
    void useAiStore.getState().loadProgress()
  } finally {
    suspended = false
    signature = currentSignature()
    schedule()
  }
}

export async function prepareVaultSwitch(): Promise<boolean> {
  suspended = true
  clearTimer()
  const flushed = await useDocStore.getState().flushAll()
  if (!flushed) {
    suspended = false
    useDocStore.setState({ lastError: '有文件保存冲突，已取消切换知识库' })
    schedule()
    return false
  }
  await saveCurrent()
  return true
}

export function cancelVaultSwitch(): void {
  suspended = false
  signature = currentSignature()
  schedule()
}

export async function switchVault(result: VaultOpenResult): Promise<void> {
  useVaultStore.getState().setVault(result)
  await restoreVaultSession(result.info.root)
  void refreshTitles()
  void useVaultStore.getState().loadRecent()
}
