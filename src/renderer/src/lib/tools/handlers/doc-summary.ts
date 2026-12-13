/** A5：文档 → AI 摘要笔记。AI 开关由 Q5 的 options.useAi 控制 */
import { buildDocNote } from '@shared/doc-note'
import { summaryToMarkdown } from '@shared/doc-summary'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { docxToHtml } from '../docx-extract'
import { extractPdfPages } from '../pdf-extract'
import { slidesToMarkdown, parsePptx } from '../ppt-extract'
import { htmlToMarkdown } from '@shared/html-to-md'
import { pdfPagesToMarkdown } from '@shared/pdf-text-layout'

async function extractPlainText(rel: string): Promise<string> {
  const binary = await api.file.readAny(rel)
  if (rel.toLowerCase().endsWith('.pdf')) return pdfPagesToMarkdown(await extractPdfPages(binary.data))
  if (rel.toLowerCase().endsWith('.docx')) return htmlToMarkdown(await docxToHtml(binary.data))
  return slidesToMarkdown(await parsePptx(binary.data))
}

export async function docSummary(rel: string, options: { useAi?: boolean } = {}): Promise<string[]> {
  if (options.useAi === false) throw new Error('AI 摘要工具已在右键菜单中关闭，请开启后重试')
  const text = await extractPlainText(rel)
  const result = await api.ai.summarizeDoc({ text, sourceRel: rel })
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: `${summaryToMarkdown(result)}\n\n> 本次调用 ${result.calls} 次 DeepSeek。`,
    tool: 'AI 摘要',
    toolKind: 'ai',
    date: new Date().toISOString().slice(0, 10)
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('doc-summary', docSummary)
