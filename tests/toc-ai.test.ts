// tests/toc-ai.test.ts
import { describe, expect, it } from 'vitest'
import { aiItemsToToc, parseAiTocItems, resolveAiTargets } from '../src/shared/toc-ai'
import type { AiTocItem } from '../src/shared/toc-model'
import type { RawHeading } from '../src/shared/toc-parse'

describe('AI JSON 解析', () => {
  it('解析 json_object 的 items 并夹紧 level、过滤空 sourceTitle', () => {
    const raw = '```json\n{"items":[{"title":"概述","level":2,"sourceTitle":"第一章 概述"},{"title":"坏","level":99,"sourceTitle":""}]}\n```'
    const items = parseAiTocItems(raw)
    expect(items).toHaveLength(1)
    expect(items[0].sourceTitle).toBe('第一章 概述')
    expect(items[0].level).toBe(2)
  })
  it('非法 JSON 抛错', () => {
    expect(() => parseAiTocItems('not json')).toThrow()
  })
})

const local: RawHeading[] = [
  { title: '第一章 概述', level: 1, target: { kind: 'line', line: 5, slug: '第一章-概述' } },
  { title: '第二章 背景', level: 1, target: { kind: 'line', line: 20, slug: '第二章-背景' } }
]

describe('resolveAiTargets 三种匹配', () => {
  it('精确匹配', () => {
    const items: AiTocItem[] = [{ title: '总览', level: 1, sourceTitle: '第一章 概述' }]
    expect(resolveAiTargets(items, local)[0].target).toEqual(local[0].target)
  })
  it('归一化匹配（空白差异）', () => {
    const items: AiTocItem[] = [{ title: '总览', level: 1, sourceTitle: '第一章  概述' }]
    expect(resolveAiTargets(items, local)[0].target).toEqual(local[0].target)
  })
  it('不匹配 → none（置灰），标题仍显示 AI 措辞', () => {
    const items: AiTocItem[] = [{ title: '臆造章节', level: 1, sourceTitle: '不存在的标题' }]
    const tree = aiItemsToToc(items, local)
    expect(tree[0].target.kind).toBe('none')
    expect(tree[0].title).toBe('臆造章节')
  })
})
