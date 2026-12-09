import { expect, it } from 'vitest'
import { applyTemplate, templateVars } from '../src/shared/template'

it('替换模板中的日期、时间与标题变量', () => {
  const content = '# {{ title }}\n日期：{{date}} {{time}}，再次 {{title}}'
  expect(
    applyTemplate(content, { title: '读书笔记', date: '2026-12-08', time: '09:05' })
  ).toBe('# 读书笔记\n日期：2026-12-08 09:05，再次 读书笔记')
})

it('未知变量保持原样', () => {
  expect(applyTemplate('{{author}} {{date}}', { title: '', date: 'd', time: 't' })).toBe(
    '{{author}} d'
  )
})

it('按本地时间生成模板变量', () => {
  expect(templateVars('错题', new Date(2026, 0, 2, 3, 4))).toEqual({
    title: '错题',
    date: '2026-01-02',
    time: '03:04'
  })
})
