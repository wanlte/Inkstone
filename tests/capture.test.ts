import { expect, it } from 'vitest'
import { buildCaptureNote, captureRel, sanitizeNoteTitle } from '../src/shared/capture'

it('清洗非法文件名并截断', () => {
  expect(sanitizeNoteTitle('  快速恢复: 怎么/避免*回退?\n第二行')).toBe('快速恢复 怎么 避免 回退')
  expect(sanitizeNoteTitle('...')).toBe('未命名摘录')
  expect(sanitizeNoteTitle('长'.repeat(60))).toHaveLength(40)
})

it('拼装摘录笔记', () => {
  expect(captureRel('笔记', 'TCP')).toBe('笔记/TCP.md')
  expect(captureRel('', 'TCP')).toBe('TCP.md')
  const note = buildCaptureNote('TCP', '慢启动每 RTT 翻倍', '2026-12-08 15:20')
  expect(note).toContain('# TCP')
  expect(note).toContain('摘录时间：2026-12-08 15:20')
  expect(note).toContain('慢启动每 RTT 翻倍')
})
