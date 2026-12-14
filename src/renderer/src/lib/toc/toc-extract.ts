/** 本地目录纯分发：把已抽取的原始数据归一为 TocNode（不触达 DOM/IO） */
import type { DocKind } from '@shared/file-kind'
import type { PdfTextPage } from '@shared/pdf-text-layout'
import type { TocNode } from '@shared/toc-model'
import { docxHtmlToToc, htmlSourceToToc, markdownToToc, slidesToToc } from '@shared/toc-parse'
import { outlineToToc, pdfPagesToToc } from '@shared/toc-pdf'

export interface TocRawSource {
  kind: DocKind
  text?: string
  html?: string
  slides?: Array<{ index: number; title: string }>
  pdfPages?: PdfTextPage[]
  outline?: Array<{ title: string; page: number }>
}

export function buildLocalToc(source: TocRawSource): TocNode[] {
  switch (source.kind) {
    case 'markdown':
      return markdownToToc(source.text ?? '')
    case 'html':
      return htmlSourceToToc(source.text ?? '')
    case 'word':
      return docxHtmlToToc(source.html ?? '')
    case 'ppt':
      return slidesToToc(source.slides ?? [])
    case 'pdf':
      return source.outline && source.outline.length
        ? outlineToToc(source.outline)
        : pdfPagesToToc(source.pdfPages ?? [])
  }
}
