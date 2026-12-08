import { registerAiIpc } from './ai'
import { registerFileIpc } from './file'
import { registerLinksIpc } from './links'
import { registerSearchIpc } from './search'
import { registerVaultIpc } from './vault'

export function registerIpcHandlers(): void {
  registerVaultIpc()
  registerFileIpc()
  registerLinksIpc()
  registerSearchIpc()
  registerAiIpc()
}
