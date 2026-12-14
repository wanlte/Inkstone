/** 渲染进程薄适配：从 docStore / 既有抽取能力收集目录原始数据与 AI 正文 */
import type { DocKind } from '@shared/file-kind'
import { htmlToMarkdown } from '@shared/html-to-md'
import { pdfPagesToMarkdown } from '@shared/pdf-text-layout'
import { docxToHtml } from '../tools/docx-extract'
import { extractPdfPages } from '../tools/pdf-extract'
import { parsePptx, slidesToMarkdown } from '../tools/ppt-extract'
import { extractPdfOutlineSafely } from './pdf-outline'
import type { TocRawSource } from './toc-extract'

export interface TocFileInput {
  kind: DocKind
  content: string
  binary: ArrayBuffer | null
}

export interface TocSourceRead {
  raw: TocRawSource
  aiText: string
}

export async function readTocSource(input: TocFileInput): Promise<TocSourceRead> {
  if (input.kind === 'markdown' || input.kind === 'html') {
    return { raw: { kind: input.kind, text: input.content }, aiText: input.content }
  }
  if (!input.binary) throw new Error('文档内容尚未加载，请重新打开后再生成目录')
  if (input.kind === 'word') {
    const html = await docxToHtml(input.binary)
    return { raw: { kind: 'word', html }, aiText: htmlToMarkdown(html) }
  }
  if (input.kind === 'ppt') {
    const slides = await parsePptx(input.binary)
    return {
      raw: { kind: 'ppt', slides: slides.map((s) => ({ index: s.index, title: s.title })) },
      aiText: slidesToMarkdown(slides)
    }
  }
  const outline = await extractPdfOutlineSafely(input.binary)
  const pages = await extractPdfPages(input.binary)
  return { raw: { kind: 'pdf', outline, pdfPages: pages }, aiText: pdfPagesToMarkdown(pages) }
}
