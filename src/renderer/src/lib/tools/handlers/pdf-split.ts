/** C1：按页码范围拆分为多个新 PDF；原文件不动（Q1/Q3） */
import { PDFDocument } from 'pdf-lib'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { parsePageGroups } from '@shared/page-range'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'

export async function pdfSplit(
  rel: string,
  options: { pageRanges?: string } = {}
): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const source = await PDFDocument.load(binary.data.slice(0), { ignoreEncryption: true })
  const groups = parsePageGroups(options.pageRanges ?? '', source.getPageCount())
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const outputs: string[] = []
  for (const group of groups) {
    const doc = await PDFDocument.create()
    const copied = await doc.copyPages(source, group)
    for (const page of copied) doc.addPage(page)
    const bytes = await doc.save()
    const start = group[0] + 1
    const end = group[group.length - 1] + 1
    const suffix = start === end ? `${start}` : `${start}-${end}`
    const target = nextFreeRel(taken, dir, `${stem}-${suffix}`, '.pdf')
    taken.add(target.toLowerCase())
    const created = await api.file.createBinary(
      target,
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    )
    outputs.push(created.rel)
  }
  await api.events.append({ type: 'import', input: rel, output: outputs.join(', '), sources: [rel] })
  return outputs
}

registerHandler('pdf-split', pdfSplit)
