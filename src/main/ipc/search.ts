import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { SearchHit } from '../../shared/types'
import { searchIndex } from '../services/search-index'
import { vaultService } from '../services/vault-service'

export function registerSearchIpc(): void {
  ipcMain.handle(IPC.searchQuery, async (_event, query: string): Promise<SearchHit[]> => {
    const root = vaultService.currentRoot
    if (!root || typeof query !== 'string' || !query.trim()) return []
    return searchIndex.query(root, query)
  })
}
