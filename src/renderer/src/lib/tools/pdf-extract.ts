/** A1：pdfjs 取文。用 legacy 入口（自带 core-js 垫片，兼容 node 与浏览器）+ worker */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfTextPage } from '@shared/pdf-text-layout'

GlobalWorkerOptions.workerSrc = workerUrl

export async function extractPdfPages(data: ArrayBuffer): Promise<PdfTextPage[]> {
  const task = getDocument({ data: data.slice(0) })
  const pdf = await task.promise
  const pages: PdfTextPage[] = []
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      const items = content.items
        .filter((raw): raw is Extract<typeof raw, { str: string }> => 'str' in raw)
        .map((raw) => ({
          str: raw.str,
          x: Number(raw.transform[4]) || 0,
          y: Number(raw.transform[5]) || 0,
          fontSize: Math.abs(Number(raw.transform[3])) || raw.height || 12
        }))
      pages.push({ pageNumber: n, items })
    }
  } finally {
    await task.destroy()
  }
  return pages
}
