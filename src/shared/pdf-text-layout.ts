/** A1：pdfjs 文本项 → Markdown 的启发式排版（非版面解析，需对用户标注折扣） */
export interface PdfTextItem {
  str: string
  x: number
  y: number
  fontSize: number
}

export interface PdfTextPage {
  pageNumber: number
  items: PdfTextItem[]
}

const LINE_TOLERANCE = 4

export function looksLikeScan(pages: readonly PdfTextPage[]): boolean {
  return pages.every((page) => page.items.every((item) => !item.str.trim()))
}

function median(values: number[]): number {
  if (values.length === 0) return 12
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

export function pageItemsToMarkdown(page: PdfTextPage): string {
  const useful = page.items.filter((item) => item.str.trim())
  if (useful.length === 0) return ''
  const base = median(useful.map((item) => item.fontSize))
  const sorted = [...useful].sort((a, b) =>
    Math.abs(b.y - a.y) <= LINE_TOLERANCE ? a.x - b.x : b.y - a.y
  )
  const lines: PdfTextItem[][] = []
  for (const item of sorted) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last[0].y - item.y) <= LINE_TOLERANCE) last.push(item)
    else lines.push([item])
  }

  const out: string[] = []
  for (const line of lines) {
    const ordered = [...line].sort((a, b) => a.x - b.x)
    const size = Math.max(...ordered.map((item) => item.fontSize))
    const text = ordered
      .map((item) => item.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text) continue
    const indent = ordered[0].x > 80 ? '  ' : ''
    if (size >= base * 1.4 && text.length <= 80) out.push(`## ${text}`, '')
    else if (/^[-•·*]\s*/.test(text)) out.push(`${indent}- ${text.replace(/^[-•·*]\s*/, '')}`)
    else out.push(`${indent}${text}`)
  }
  return out.join('\n').trim()
}

export function pdfPagesToMarkdown(pages: readonly PdfTextPage[]): string {
  if (looksLikeScan(pages)) {
    return '> 未检测到文本层，该 PDF 可能是扫描件。本期不支持 OCR，请更换有文本层的来源。'
  }
  const blocks: string[] = []
  for (const page of pages) {
    const body = pageItemsToMarkdown(page)
    if (body) blocks.push(`<!-- 第 ${page.pageNumber} 页 -->\n\n${body}`)
  }
  return blocks.join('\n\n')
}
