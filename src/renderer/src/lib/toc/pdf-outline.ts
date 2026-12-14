/** PDF 书签 outline（保守版：只取顶层）。失败静默返回空，交给字号启发式兜底 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export interface PdfOutlineItem {
  title: string
  page: number
}

export async function extractPdfOutlineSafely(data: ArrayBuffer): Promise<PdfOutlineItem[]> {
  try {
    const task = getDocument({ data: data.slice(0) })
    try {
      const pdf = await task.promise
      const outline = await pdf.getOutline()
      const out: PdfOutlineItem[] = []
      for (const item of outline ?? []) {
        if (!item.title) continue
        let page = 1
        const dest = item.dest
        try {
          if (Array.isArray(dest)) {
            page = (await pdf.getPageIndex(dest[0] as { num: number; gen: number })) + 1
          } else if (typeof dest === 'string') {
            const resolved = await pdf.getDestination(dest)
            if (resolved) page = (await pdf.getPageIndex(resolved[0])) + 1
          }
        } catch {
          page = 1
        }
        out.push({ title: item.title, page })
      }
      return out
    } finally {
      await task.destroy()
    }
  } catch {
    return []
  }
}
