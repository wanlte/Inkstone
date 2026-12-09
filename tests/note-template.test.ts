import { describe, expect, it } from 'vitest'
import {
  appendReuseRecord,
  buildNoteTemplate,
  ensureNoteTemplate,
  hasNoteTemplateHead
} from '../src/shared/note-template'

describe('buildNoteTemplate', () => {
  it('生成规格模板', () => {
    const text = buildNoteTemplate({
      name: 'Redis ZSET',
      conclusion: '适合排行榜但不支持分页',
      remark: '回答排行榜选型',
      intro: '介绍 ZSET 的用法与局限',
      tags: ['Redis', '数据结构'],
      source: 'https://example.com',
      date: '2026-12-09'
    })
    expect(text.split('\n')[0]).toBe('# 【Redis ZSET】适合排行榜但不支持分页')
    expect(text).toContain('备注：回答排行榜选型\n')
    expect(text).toContain('介绍：介绍 ZSET 的用法与局限\n')
    expect(text).toContain('标签：#Redis #数据结构\n')
    expect(text).toContain('来源：https://example.com ｜ 记录日期：2026-12-09\n')
    for (const line of [
      '## 正文',
      '- 核心观点：',
      '- 关键细节（代码 / 数据 / 步骤）：',
      '- 适用场景：',
      '- 局限与反例：',
      '## 关联',
      '- 相关笔记：[[]]',
      '## 复用记录'
    ]) {
      expect(text).toContain(line)
    }
    expect(text.endsWith('\n')).toBe(true)
  })

  it('无附加字段时保留占位空行', () => {
    const text = buildNoteTemplate({ name: '临时', date: '2026-12-09' })
    expect(text.split('\n')[0]).toBe('# 【临时】')
    expect(text).toContain('标签：\n')
    expect(text).toContain('来源： ｜ 记录日期：2026-12-09\n')
  })

  it('可附带原文正文且位于正文段内', () => {
    const text = buildNoteTemplate({ name: '导入', date: '2026-12-09', body: '原文内容' })
    expect(text).toContain('原文内容')
    expect(text.indexOf('原文内容')).toBeLessThan(text.indexOf('## 关联'))
    expect(text.indexOf('原文内容')).toBeGreaterThan(text.indexOf('## 正文'))
  })
})

describe('hasNoteTemplateHead', () => {
  it('识别模板头', () => {
    expect(hasNoteTemplateHead(buildNoteTemplate({ name: 'x', date: '2026-12-09' }))).toBe(true)
  })

  it('普通笔记不识别', () => {
    expect(hasNoteTemplateHead('# 普通笔记\n正文')).toBe(false)
    expect(hasNoteTemplateHead('')).toBe(false)
  })
})

describe('ensureNoteTemplate', () => {
  it('缺模板头的正文按笔记名包裹', () => {
    const text = ensureNoteTemplate('笔记/导入示例.md', '# 旧标题\n正文', '2026-12-09')
    expect(hasNoteTemplateHead(text)).toBe(true)
    expect(text.split('\n')[0]).toBe('# 【导入示例】')
    expect(text).toContain('旧标题\n正文')
    expect(text).toContain('记录日期：2026-12-09')
  })

  it('已有模板头不改动', () => {
    const base = buildNoteTemplate({ name: 'x', date: '2026-12-09' })
    expect(ensureNoteTemplate('x.md', base, '2026-12-10')).toBe(base)
  })
})

describe('appendReuseRecord', () => {  const base = buildNoteTemplate({ name: 'x', date: '2026-12-09' })

  it('追加到已有复用记录段', () => {
    const next = appendReuseRecord(base, { date: '2026-12-10', purpose: '回答面试问题' })
    expect(next).toContain('- 2026-12-10 ｜ 用于：回答面试问题')
    expect(next.match(/## 复用记录/g)).toHaveLength(1)
  })

  it('多次追加按顺序累积', () => {
    const once = appendReuseRecord(base, { date: '2026-12-10', purpose: '第一篇' })
    const twice = appendReuseRecord(once, { date: '2026-12-11', purpose: '第二篇' })
    expect(twice.indexOf('第一篇')).toBeLessThan(twice.indexOf('第二篇'))
  })

  it('没有复用段时补段', () => {
    const source = '# 旧笔记\n\n正文\n'
    const next = appendReuseRecord(source, { date: '2026-12-10', purpose: '写方案' })
    expect(next).toContain('## 复用记录\n- 2026-12-10 ｜ 用于：写方案')
    expect(next.startsWith('# 旧笔记\n\n正文')).toBe(true)
  })

  it('不修改段外内容', () => {
    const next = appendReuseRecord(base, { date: '2026-12-10', purpose: 'a' })
    const beforeSection = base.split('## 复用记录')[0]
    expect(next.startsWith(beforeSection)).toBe(true)
  })
})
