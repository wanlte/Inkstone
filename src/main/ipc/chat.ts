import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { ChatSessionRecord } from '../../shared/types'
import { loadChatSessions, saveChatSessions } from '../services/chat-session-service'

export function registerChatIpc(): void {
  ipcMain.handle(IPC.chatSessionsLoad, async (_event, root: string): Promise<ChatSessionRecord[]> => {
    if (typeof root !== 'string' || !root) return []
    return loadChatSessions(root)
  })

  ipcMain.handle(
    IPC.chatSessionsSave,
    async (_event, root: string, sessions: ChatSessionRecord[]): Promise<void> => {
      if (typeof root !== 'string' || !root || !Array.isArray(sessions)) return
      saveChatSessions(root, sessions.filter((session) => session && typeof session === 'object'))
    }
  )
}