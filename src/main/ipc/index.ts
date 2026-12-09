import { registerAiIpc } from './ai'
import { registerFileIpc } from './file'
import { registerLinksIpc } from './links'
import { registerReviewIpc } from './review'
import { registerSearchIpc } from './search'
import { registerTemplateIpc } from './template'
import { registerVaultIpc } from './vault'

export function registerIpcHandlers(): void {
  registerVaultIpc()
  registerFileIpc()
  registerLinksIpc()
  registerSearchIpc()
  registerReviewIpc()
  registerTemplateIpc()
  registerAiIpc()
}
