import { expect, it } from 'vitest'
import { buildDocNote } from '../src/shared/doc-note'
import { hasNoteTemplateHead } from '../src/shared/note-template'

it('抽取笔记套模板头，标题取正文首个 H1，正文保留', () => {
  const md = buildDocNote({
    stem: '报告',
    sourceRel: '资料/报告.pdf',
    body: '# 年度报告\n\n正文第一段\n',
    tool: 'PDF 抽取正文',
    toolKind: 'pdf',
    date: '2026-12-13'
  })
  expect(hasNoteTemplateHead(md)).toBe(true)
  expect(md.split('\n')[0]).toBe('# 【报告】年度报告')
  expect(md).toContain('来源：资料/报告.pdf')
  expect(md).toContain('正文第一段')
  expect(md).toContain('#pdf抽取')
})

it('无标题时标题只有书名号；启发式折扣写进备注', () => {
  const md = buildDocNote({
    stem: '扫描件',
    sourceRel: '扫描件.pdf',
    body: '第一段\n',
    tool: 'PDF 抽取正文',
    toolKind: 'pdf',
    date: '2026-12-13',
    caveat: '启发式还原，标题层级 / 表格 / 多栏可能失真'
  })
  expect(md.split('\n')[0]).toBe('# 【扫描件】')
  expect(md).toContain('启发式还原')
})
