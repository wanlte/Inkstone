/** D1：CSV → md 表格笔记 */
import { buildDocNote } from '@shared/doc-note'
import { csvToMarkdown, decodeCsvBytes, parseCsv } from '@shared/csv-md'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'

export async function csvToMd(rel: string, _options?: unknown): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const rows = parseCsv(decodeCsvBytes(new Uint8Array(binary.data)))
  if (rows.length === 0) throw new Error('CSV 文件是空的')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: csvToMarkdown(rows),
    tool: 'CSV 转表格',
    toolKind: 'csv',
    date: new Date().toISOString().slice(0, 10)
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('csv-to-md', csvToMd)
