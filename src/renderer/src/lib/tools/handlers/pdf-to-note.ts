/** A1：PDF 正文抽取为笔记；必须标注启发式折扣与扫描件限制 */
import { buildDocNote } from '@shared/doc-note'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { looksLikeScan, pdfPagesToMarkdown } from '@shared/pdf-text-layout'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { extractPdfPages } from '../pdf-extract'

export async function pdfToNote(rel: string, _options?: unknown): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const pages = await extractPdfPages(binary.data)
  if (looksLikeScan(pages)) throw new Error('未检测到文本层，该 PDF 可能是扫描件；本期不支持 OCR')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: pdfPagesToMarkdown(pages),
    tool: 'PDF 抽取正文',
    toolKind: 'pdf',
    date: new Date().toISOString().slice(0, 10),
    caveat: '启发式还原，标题层级 / 表格 / 多栏排版 / 页眉页脚可能失真'
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('pdf-to-note', pdfToNote)
