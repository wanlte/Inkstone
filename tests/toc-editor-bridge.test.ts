// tests/toc-editor-bridge.test.ts
import { expect, it } from 'vitest'
import { clampLine, registerEditorView, revealLineInEditor } from '../src/renderer/src/lib/editor-bridge'

it('clampLine 夹取到 1..totalLines', () => {
  expect(clampLine(0, 10)).toBe(1)
  expect(clampLine(99, 10)).toBe(10)
  expect(clampLine(3, 0)).toBe(1)
  expect(clampLine(2.8, 10)).toBe(2)
})

it('无编辑器时 revealLineInEditor 返回 false', () => {
  registerEditorView(null)
  expect(revealLineInEditor(3)).toBe(false)
})
