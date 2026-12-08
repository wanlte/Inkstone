import { create } from 'zustand'
import type { TreeNode, VaultInfo } from '@shared/types'
import { api } from '../api'

interface VaultState {
  info: VaultInfo | null
  tree: TreeNode[]
  loading: boolean
  init: () => Promise<void>
  openVault: () => Promise<boolean>
  refreshTree: () => Promise<void>
}

export const useVaultStore = create<VaultState>((set, get) => ({
  info: null,
  tree: [],
  loading: false,

  async init() {
    set({ loading: true })
    try {
      const info = await api.vault.current()
      if (info) {
        const tree = await api.vault.tree()
        set({ info, tree })
      }
    } finally {
      set({ loading: false })
    }
  },

  async openVault() {
    const result = await api.vault.open()
    if (!result) return false
    set({ info: result.info, tree: result.tree })
    return true
  },

  async refreshTree() {
    if (!get().info) return
    const tree = await api.vault.tree()
    set({ tree })
  }
}))
