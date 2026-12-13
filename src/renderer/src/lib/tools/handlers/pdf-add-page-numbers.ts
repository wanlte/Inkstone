/** C2：添加页码；生成新文件，不覆盖原文件；中文字体缺失时给出人话提示 */
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { addPageNumbers, type PageNumberOptions } from '../../pdf-edit'

export async function pdfAddPageNumbers(
  rel: string,
  options: PageNumberOptions = {}
): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const fontBytes = options.fontBytes ?? (await api.file.systemFont())
  if (!fontBytes) {
    throw new Error('未找到中文字体，页码可能显示异常；请检查系统字体后重试')
  }
  const result = await addPageNumbers(binary.data, {
    fontBytes,
    start: options.start,
    skipFirst: options.skipFirst,
    position: options.position,
    fontSize: options.fontSize
  })
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, `${stem}-页码`, '.pdf')
  const created = await api.file.createBinary(target, result.data)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('pdf-add-page-numbers', pdfAddPageNumbers)
