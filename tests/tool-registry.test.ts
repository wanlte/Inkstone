import { expect, it } from 'vitest'
import {
  TOOL_REGISTRY,
  toolsForFile,
  toolsForEntry,
  getTool,
  type ToolId
} from '../src/shared/tool-registry'

it('三个入口按注册表渲染，且顶栏无新增按钮', () => {
  expect(toolsForFile('报告.pdf').map((t) => t.id)).toEqual([
    'pdf-to-note', 'doc-summary', 'pdf-split', 'pdf-add-page-numbers'
  ])
  expect(toolsForFile('方案.docx').map((t) => t.id)).toEqual(['word-to-note', 'doc-summary'])
  expect(toolsForFile('演示.pptx').map((t) => t.id)).toEqual(['ppt-to-note', 'doc-summary'])
  expect(toolsForFile('数据.csv').map((t) => t.id)).toEqual(['csv-to-md'])
  expect(toolsForFile('笔记.md').map((t) => t.id)).toEqual(['md-to-csv'])
  expect(toolsForFile('未知.exe')).toEqual([])
})

it('入口归属与 AI 开关声明正确（Q5）', () => {
  expect(toolsForEntry('viewer').every((t) => t.entry.includes('viewer'))).toBe(true)
  expect(toolsForEntry('context').length).toBeGreaterThan(0)
  expect(getTool('doc-summary')?.needsAi).toBe(true)
  expect(getTool('word-to-note')?.needsAi).toBe(false)
  expect(getTool('pdf-split')?.destructive).toBe(true)
  expect(TOOL_REGISTRY.every((t) => (t.id as string) !== 'topbar')).toBe(true)
})

it('注册表 id 唯一', () => {
  const ids: ToolId[] = TOOL_REGISTRY.map((t) => t.id)
  expect(new Set(ids).size).toBe(ids.length)
})
