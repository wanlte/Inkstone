import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { ImportPreview } from '../../shared/types'

const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const MAX_INTRO_CHARS = 300

function firstIntro(content: string): string {
  const blocks = content.split(/\r?\n\s*\r?\n/)
  for (const block of blocks) {
    const text = block
      .split(/\r?\n/)
      .map((line) => line.replace(/^#{1,6}\s*/, '').trim())
      .filter(Boolean)
      .join(' ')
      .trim()
    if (text) return text.slice(0, MAX_INTRO_CHARS)
  }
  return ''
}

function decodeText(buffer: Buffer): string {
  if (buffer.includes(0)) {
    throw new Error('该文件看起来不是文本文件，无法导入')
  }
  const text = buffer.toString('utf8')
  if (text.includes('\uFFFD')) {
    throw new Error('文件不是 UTF-8 编码，请先转存为 UTF-8 后再导入')
  }
  return text
}

export function registerImportIpc(): void {
  ipcMain.handle(IPC.importPick, async (event): Promise<ImportPreview | null> => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      properties: ['openFile'],
      title: '选择要导入的本地文件',
      filters: [
        { name: '文本笔记', extensions: ['md', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const sourcePath = result.filePaths[0]
    if (result.canceled || !sourcePath) return null

    const info = await stat(sourcePath)
    if (!info.isFile()) throw new Error('所选路径不是文件')
    if (info.size > MAX_IMPORT_BYTES) throw new Error('文件超过 2MB，暂不支持导入')

    const buffer = await readFile(sourcePath)
    const content = decodeText(buffer)
    const name = path.basename(sourcePath).replace(/\.[^.]+$/, '') || '导入笔记'
    return {
      sourcePath,
      name,
      intro: firstIntro(content),
      content
    }
  })
}
