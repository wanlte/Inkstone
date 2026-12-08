import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { Backlink, LinkGraph, TitleEntry } from '../../shared/types'
import { linkIndex } from '../services/link-index'

export function registerLinksIpc(): void {
  ipcMain.handle(IPC.linksBacklinks, (_event, rel: string): Backlink[] => linkIndex.backlinks(rel))
  ipcMain.handle(IPC.linksTitles, (): TitleEntry[] => linkIndex.titles())

  ipcMain.handle(
    IPC.linksResolve,
    (_event, sourceRel: string, target: string): string | null => {
      if (typeof sourceRel !== 'string' || typeof target !== 'string') {
        throw new Error('参数非法')
      }
      return linkIndex.resolve(sourceRel, target)
    }
  )

  ipcMain.handle(IPC.linksGraph, (_event, rel: string, depth?: number): LinkGraph => {
    if (typeof rel !== 'string' || !rel) throw new Error('参数非法')
    return linkIndex.neighbors(rel, typeof depth === 'number' ? depth : 1)
  })

  ipcMain.handle(IPC.linksFullGraph, (): LinkGraph => linkIndex.fullGraph())
}
