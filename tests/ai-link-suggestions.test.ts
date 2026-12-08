import { describe, expect, it } from 'vitest'
import { parseLinkSuggestions } from '../src/main/services/ai-service'

const valid = new Set(['笔记/操作系统.md', '网络.md', '数据结构.md'])

describe('parseLinkSuggestions', () => {
  it('解析合法 JSON 并推导标题', () => {
    const raw = JSON.stringify({
      related: [
        { notePath: '笔记/操作系统.md', reason: '同属系统课程' },
        { notePath: '网络.md', reason: '页表与缓存相关' }
      ]
    })
    const result = parseLinkSuggestions(raw, valid, '当前.md')
    expect(result).toEqual([
      { path: '笔记/操作系统.md', title: '操作系统', reason: '同属系统课程' },
      { path: '网络.md', title: '网络', reason: '页表与缓存相关' }
    ])
  })

  it('过滤不存在的路径、自身与重复项', () => {
    const raw = JSON.stringify({
      related: [
        { notePath: '不存在.md', reason: 'x' },
        { notePath: '当前.md', reason: 'x' },
        { notePath: '网络.md', reason: 'ok' },
        { notePath: '网络.md', reason: '重复' }
      ]
    })
    const result = parseLinkSuggestions(raw, new Set([...valid, '当前.md']), '当前.md')
    expect(result.map((item) => item.path)).toEqual(['网络.md'])
  })

  it('超过 6 条时截断', () => {
    const paths = Array.from({ length: 10 }, (_, i) => `n${i}.md`)
    const raw = JSON.stringify({
      related: paths.map((path) => ({ notePath: path, reason: 'r' }))
    })
    const result = parseLinkSuggestions(raw, new Set(paths), '当前.md')
    expect(result).toHaveLength(6)
  })

  it('非 JSON 或结构不对时返回空数组', () => {
    expect(parseLinkSuggestions('不是 JSON', valid, '当前.md')).toEqual([])
    expect(parseLinkSuggestions('{"foo":1}', valid, '当前.md')).toEqual([])
    expect(parseLinkSuggestions('```json\n{"related":[]}\n```', valid, '当前.md')).toEqual([])
  })

  it('兼容包在代码块围栏里的 JSON', () => {
    const raw = '```json\n{"related":[{"notePath":"网络.md","reason":"r"}]}\n```'
    expect(parseLinkSuggestions(raw, valid, '当前.md')).toHaveLength(1)
  })
})
