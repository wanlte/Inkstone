/** A2：Word 正文抽取为笔记。产物与源同目录（Q1），套模板（Q4），命名走 nextFreeRel（Q2） */
import { buildDocNote } from '@shared/doc-note'
import { htmlToMarkdown } from '@shared/html-to-md'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { docxToHtml } from '../docx-extract'

export async function wordToNote(rel: string, _options?: unknown): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const md = htmlToMarkdown(await docxToHtml(binary.data))
  if (!md.trim()) throw new Error('未从 Word 文档中提取到正文')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: md,
    tool: 'Word 抽取正文',
    toolKind: 'word',
    date: new Date().toISOString().slice(0, 10)
  })
  const created = await api.file.create(target, note)
  await api.events.append({
    type: 'import',
    input: rel,
    output: created.rel,
    sources: [rel]
  })
  return [created.rel]
}

registerHandler('word-to-note', wordToNote)
