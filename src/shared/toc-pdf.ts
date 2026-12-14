/** PDF 页码目录：outline 转换 + 无书签时的保守字号启发式（纯函数） */
import type { PdfTextPage } from './pdf-text-layout'
import { buildTocTree, type TocNode } from './toc-model'

export interface PdfHeadingCandidate {
  title: string
  level: number
  target: { kind: 'page'; page: number }
}

export function inferPdfHeadings(
  pages: readonly PdfTextPage[],
  ratio = 1.25,
  maxChars = 40
): PdfHeadingCandidate[] {
  const sizes: number[] = []
  for (const page of pages) {
    for (const item of page.items) if (item.fontSize > 0) sizes.push(item.fontSize)
  }
  if (sizes.length === 0) return []
  // 正文字号 = 出现频率最高的字号（并列取较小者），比中位数更抗标题样本干扰
  const freq = new Map<number, number>()
  for (const s of sizes) freq.set(s, (freq.get(s) ?? 0) + 1)
  let body = sizes[0]
  for (const [size, count] of freq) {
    if (count > (freq.get(body) ?? 0) || (count === (freq.get(body) ?? 0) && size < body)) body = size
  }
  const out: PdfHeadingCandidate[] = []
  for (const page of pages) {
    for (const item of page.items) {
      const title = item.str.trim()
      if (!title || title.length > maxChars) continue
      if (item.fontSize < body * ratio) continue
      out.push({
        title,
        level: Math.max(1, Math.min(6, Math.round(item.fontSize / body))),
        target: { kind: 'page', page: page.pageNumber }
      })
    }
  }
  return out
}

export function outlineToToc(items: readonly { title: string; page: number }[]): TocNode[] {
  return buildTocTree(
    items.map((i) => ({ title: i.title, level: 1, target: { kind: 'page' as const, page: i.page } })),
    'local'
  )
}

export function pdfPagesToToc(pages: readonly PdfTextPage[]): TocNode[] {
  return buildTocTree(inferPdfHeadings(pages), 'local')
}
