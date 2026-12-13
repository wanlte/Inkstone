/** A3：PPT 大纲抽取为笔记 */
import { buildDocNote } from '@shared/doc-note'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { parsePptx, slidesToMarkdown } from '../ppt-extract'

export async function pptToNote(rel: string, _options?: unknown): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const slides = await parsePptx(binary.data)
  if (slides.length === 0) throw new Error('该 PPT 没有可提取的文字（可能全部为图片）')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: slidesToMarkdown(slides),
    tool: 'PPT 抽取大纲',
    toolKind: 'ppt',
    date: new Date().toISOString().slice(0, 10),
    caveat: '只取文字，图片 / 图表 / 动画不进笔记'
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('ppt-to-note', pptToNote)
