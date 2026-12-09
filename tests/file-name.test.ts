import { expect, it } from 'vitest'
import { sanitizeFileStem } from '../src/shared/file-name'

it('清洗文件名中的路径与链接符号', () => {
  expect(sanitizeFileStem(' TCP/慢启动: 第一*课? ')).toBe('TCP 慢启动 第一 课')
  expect(sanitizeFileStem('[[双向链接]]')).toBe('双向链接')
})

it('空白输入使用回退名并可清空回退', () => {
  expect(sanitizeFileStem('   ')).toBe('未命名笔记')
  expect(sanitizeFileStem('...', '')).toBe('')
})

it('限制文件名长度', () => {
  expect(sanitizeFileStem('长'.repeat(100))).toHaveLength(60)
})
