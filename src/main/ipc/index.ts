import { registerAiIpc } from './ai'
import { registerChatIpc } from './chat'
import { registerEventsIpc } from './events'
import { registerFileIpc } from './file'
import { registerImportIpc } from './import'
import { registerLinksIpc } from './links'
import { registerPluginsIpc } from './plugins'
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
  registerImportIpc()
  registerAiIpc()
  registerChatIpc()
  registerPluginsIpc()
  registerEventsIpc()
}
