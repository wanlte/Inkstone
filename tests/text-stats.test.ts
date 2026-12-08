import { describe, expect, it } from 'vitest'
import { countText } from '../src/shared/text-stats'

describe('countText', () => {
  it('统计中英混排的字符与词数', () => {
    const counts = countText('你好 world 123\n')
    expect(counts.chars).toBe(10)
    expect(counts.words).toBe(4)
  })

  it('空串与纯空白返回 0', () => {
    expect(countText('')).toEqual({ chars: 0, words: 0 })
    expect(countText('  \n\t ')).toEqual({ chars: 0, words: 0 })
  })

  it('中文标点计入字符但不计入词', () => {
    const counts = countText('你好，世界')
    expect(counts.chars).toBe(5)
    expect(counts.words).toBe(4)
  })

  it('英文连字符与撇号视为一个词', () => {
    const counts = countText("don't well-known")
    expect(counts.words).toBe(2)
  })
})
