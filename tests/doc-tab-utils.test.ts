import { describe, expect, it } from 'vitest'
import { nextTabAfterClose } from '../src/renderer/src/stores/doc-tab-utils'

describe('nextTabAfterClose', () => {
  it('关闭中间标签时优先激活左邻', () => {
    expect(nextTabAfterClose(['a', 'b', 'c'], 'b')).toBe('a')
  })

  it('关闭第一个标签时激活右邻', () => {
    expect(nextTabAfterClose(['a', 'b', 'c'], 'a')).toBe('b')
  })

  it('关闭最后一个标签时激活左邻', () => {
    expect(nextTabAfterClose(['a', 'b', 'c'], 'c')).toBe('b')
  })

  it('只剩一个标签时返回 null', () => {
    expect(nextTabAfterClose(['a'], 'a')).toBeNull()
  })

  it('关闭未找到的路径时回退到第一个标签', () => {
    expect(nextTabAfterClose(['a', 'b'], 'x')).toBe('a')
  })
})
