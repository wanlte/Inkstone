import { expect, it } from 'vitest'
import { nextFreeRel, parentDirOf, basenameOf, splitExt } from '../src/shared/next-free-rel'

it('重名时依次追加 -2 / -3', () => {
  const taken = new Set(['报告.md', '报告-2.md'])
  expect(nextFreeRel(taken, '资料', '报告', '.md')).toBe('资料/报告-3.md')
})

it('首名不冲突时保持原名，且大小写不敏感', () => {
  expect(nextFreeRel(new Set(['a.pdf']), '', '报告', '.pdf')).toBe('报告.pdf')
  expect(nextFreeRel(new Set(['报告.PDF']), '', '报告', '.pdf')).toBe('报告-2.pdf')
})

it('根目录不带前缀斜杠', () => {
  expect(nextFreeRel(new Set(), '', 'a', '.csv')).toBe('a.csv')
  expect(parentDirOf('资料/子/a.md')).toBe('资料/子')
  expect(parentDirOf('a.md')).toBe('')
  expect(basenameOf('资料/子/a.md')).toBe('a')
  expect(splitExt('报告.PDF')).toEqual({ stem: '报告', ext: '.pdf' })
})
