import { expect, it } from 'vitest'
import {
  linkWouldBreak,
  relocatedLinkTarget,
  rewriteLink,
  rewriteReferences
} from '../src/shared/link-relocate'

it('名称链接在移动目录后仍然有效', () => {
  expect(relocatedLinkTarget('TCP', '资料/TCP.md')).toBe('TCP')
  expect(linkWouldBreak('TCP', '资料/TCP.md')).toBe(false)
})

it('路径链接跟随文件移动，并保留标题与别名', () => {
  expect(relocatedLinkTarget('笔记/TCP#慢启动', '资料/TCP.md')).toBe('资料/TCP')
  expect(linkWouldBreak('笔记/TCP', '资料/TCP.md')).toBe(true)
  expect(
    rewriteLink({ target: '笔记/TCP', heading: '慢启动', alias: '拥塞控制' }, '资料/TCP.md')
  ).toBe('[[资料/TCP#慢启动|拥塞控制]]')
})

it('改名时名称链接与路径链接都更新', () => {
  const content = '[[TCP]] 与 [[笔记/TCP]]'
  const links = [
    { start: 0, end: 7, target: 'TCP' },
    { start: 10, end: 20, target: '笔记/TCP' }
  ]
  const result = rewriteReferences(content, links, '笔记/传输控制协议.md')
  expect(result.content).toBe('[[传输控制协议]] 与 [[笔记/传输控制协议]]')
  expect(result.count).toBe(2)
})

it('从后往前改写，较长的新路径不会破坏前序偏移', () => {
  const content = 'a [[旧/一]] b [[旧/一]]'
  const links = [
    { start: 2, end: 9, target: '旧/一' },
    { start: 12, end: 19, target: '旧/一' }
  ]
  const result = rewriteReferences(content, links, '新目录/第二篇.md')
  expect(result.content).toBe('a [[新目录/第二篇]] b [[新目录/第二篇]]')
  expect(result.count).toBe(2)
})
