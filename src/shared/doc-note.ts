/** Q4：所有抽取/AI 笔记统一套 buildNoteTemplate */
import { buildNoteTemplate } from './note-template'

export interface DocNoteInput {
  stem: string
  sourceRel: string
  body: string
  tool: string
  toolKind: 'pdf' | 'word' | 'ppt' | 'csv' | 'ai'
  date: string
  caveat?: string
}

function firstHeading(body: string): string {
  for (const line of body.split(/\r?\n/)) {
    const match = /^#{1,6}\s+(.+)$/.exec(line.trim())
    if (match) return match[1].trim().slice(0, 60)
  }
  return ''
}

export function buildDocNote(input: DocNoteInput): string {
  const conclusion = firstHeading(input.body)
  const remark = [input.caveat ?? '', `由「${input.tool}」从 ${input.sourceRel} 生成`]
    .filter(Boolean)
    .join('；')
  return buildNoteTemplate({
    name: input.stem,
    conclusion,
    remark,
    intro: '',
    tags: ['文档笔记', `${input.toolKind}抽取`],
    source: input.sourceRel,
    date: input.date,
    body: input.body.trim()
  })
}
