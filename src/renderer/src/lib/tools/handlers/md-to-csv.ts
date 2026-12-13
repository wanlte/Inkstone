/** D1：md 表格 → CSV 产物（走 G1 create-binary，不进 binaryBuffers） */
import { markdownTableToRows, toCsv } from '@shared/csv-md'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'

export async function mdToCsv(rel: string, _options?: unknown): Promise<string[]> {
  const source = await api.file.read(rel)
  const rows = markdownTableToRows(source.content)
  if (rows.length === 0) throw new Error('这篇笔记里没有找到 Markdown 表格')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.csv')
  const text = toCsv(rows)
  const bytes = new TextEncoder().encode(text)
  const created = await api.file.createBinary(target, bytes.buffer as ArrayBuffer)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('md-to-csv', mdToCsv)
