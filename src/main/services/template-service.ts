import { readdir } from 'node:fs/promises'
import type { TemplateInfo } from '../../shared/types'
import { isMarkdown, resolveInsideVault } from '../lib/fs-utils'

export const TEMPLATE_DIR = '模板'

const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' })

export async function listTemplates(root: string): Promise<TemplateInfo[]> {
  try {
    const entries = await readdir(resolveInsideVault(root, TEMPLATE_DIR), { withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile() && isMarkdown(entry.name))
      .map((entry) => ({
        name: entry.name.replace(/\.md$/i, ''),
        path: `${TEMPLATE_DIR}/${entry.name}`
      }))
      .sort((a, b) => collator.compare(a.name, b.name))
  } catch {
    return []
  }
}
