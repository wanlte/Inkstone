import { create } from 'zustand'
import type { TreeNode, VaultInfo, VaultOpenResult, VaultRecent } from '@shared/types'
import { api } from '../api'

interface VaultState {
  info: VaultInfo | null
  tree: TreeNode[]
  recent: VaultRecent[]
  loading: boolean
  init: () => Promise<void>
  openDialog: () => Promise<VaultOpenResult | null>
  openPath: (root: string) => Promise<VaultOpenResult | null>
  setVault: (result: VaultOpenResult) => void
  loadRecent: () => Promise<void>
  refreshTree: () => Promise<void>
}

export const useVaultStore = create<VaultState>((set, get) => ({
  info: null,
  tree: [],
  recent: [],
  loading: false,

  async init() {
    set({ loading: true })
    try {
      const info = await api.vault.current()
      const [tree, recent] = await Promise.all([
        info ? api.vault.tree() : Promise.resolve([]),
        api.vault.recent().catch(() => [])
      ])
      set({ info, tree, recent })
    } finally {
      set({ loading: false })
    }
  },

  openDialog() {
    return api.vault.open()
  },

  openPath(root) {
    return api.vault.openPath(root)
  },

  setVault(result) {
    set({ info: result.info, tree: result.tree })
  },

  async loadRecent() {
    try {
      set({ recent: await api.vault.recent() })
    } catch {
      // 最近列表失败不影响当前库
    }
  },

  async refreshTree() {
    if (!get().info) return
    const tree = await api.vault.tree()
    set({ tree })
  }
}))
