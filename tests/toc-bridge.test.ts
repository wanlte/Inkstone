// tests/toc-bridge.test.ts
import { expect, it, vi } from 'vitest'
import { createTocBridge, pdfPageBridge, pptSlideBridge, previewAnchorBridge, wordAnchorBridge } from '../src/renderer/src/lib/toc/toc-bridge'

it('工厂注册/调用/注销语义', () => {
  const bridge = createTocBridge<number>()
  expect(bridge.goto(1)).toBe(false)
  expect(bridge.has()).toBe(false)
  const cb = vi.fn(() => true)
  const off = bridge.register(cb)
  expect(bridge.has()).toBe(true)
  expect(bridge.goto(7)).toBe(true)
  expect(cb).toHaveBeenCalledWith(7)
  off()
  expect(bridge.goto(8)).toBe(false)
})

it('四个具名单例互不干扰', () => {
  const a = vi.fn(() => true)
  const off = previewAnchorBridge.register(a)
  expect(pdfPageBridge.has()).toBe(false)
  expect(pptSlideBridge.has()).toBe(false)
  expect(wordAnchorBridge.has()).toBe(false)
  expect(previewAnchorBridge.goto('x')).toBe(true)
  off()
})
