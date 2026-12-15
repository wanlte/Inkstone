/**
 * 并排对话布局下，AI 面板与文档区之间竖向分隔条的拖动行为。
 *
 * 背景（真实 Electron 探针实测，v24.23.0）：
 *  - 分隔条监听器挂在主文档 window 上；鼠标滑过左侧文档区的 <iframe> 后，
 *    主文档收到的 mousemove 从 25 次降为 0 次，mouseup 完全丢失。
 *  - JS 侧比例钳制 0.25 与 CSS `min-width: 320px` 不一致，窄窗口出现死区。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CHAT_SPLIT_MIN,
  CHAT_SPLIT_MAX,
  CHAT_SPLIT_MIN_PX,
  clampChatSplitRatio
} from '../src/renderer/src/stores/uiStore'

const APP_CSS = readFileSync(
  resolve(__dirname, '../src/renderer/src/styles/app.css'),
  'utf-8'
)

/** 取出某个 class 选择器的声明块（只取第一次出现） */
function cssBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css)
  return match ? match[1] : ''
}

describe('分隔条拖动：iframe 不得吞掉指针事件', () => {
  it('拖动期间必须屏蔽 iframe 的指针事件', () => {
    const block = cssBlock(APP_CSS, 'body.chat-split-resizing')
    expect(block, 'body.chat-split-resizing 规则必须存在').not.toBe('')

    // 真实探针证明：不屏蔽 iframe，鼠标一进入文档区拖动就失效。
    // 规则可以写在 chat-split-resizing 块内，也可以写成
    // `body.chat-split-resizing iframe { pointer-events: none }` 独立规则。
    const iframeBlock = cssBlock(APP_CSS, 'body.chat-split-resizing iframe')
    const combined = `${block}\n${iframeBlock}`
    expect(
      combined,
      'body.chat-split-resizing 期间必须让 iframe 忽略指针事件，否则拖动跨越文档区时 mousemove/mouseup 会丢失'
    ).toMatch(/pointer-events\s*:\s*none/)
  })

  it('拖动期间仍需禁用文本选中', () => {
    const block = cssBlock(APP_CSS, 'body.chat-split-resizing')
    expect(block).toMatch(/user-select\s*:\s*none/)
  })
})

describe('分隔条宽度钳制：JS 与 CSS 必须同一套约束', () => {
  it('比例下限换算的像素不得小于 CSS 的 min-width', () => {
    const paneBlock = cssBlock(APP_CSS, '.chat-split-pane')
    const minWidthMatch = /min-width\s*:\s*(\d+)px/.exec(paneBlock)
    expect(minWidthMatch, '.chat-split-pane 必须声明像素级 min-width').not.toBeNull()

    const cssMinWidth = Number(minWidthMatch![1])
    expect(
      CHAT_SPLIT_MIN_PX,
      'JS 侧的像素下限必须与 CSS min-width 相等，否则会出现「鼠标动、面板不动」的死区'
    ).toBe(cssMinWidth)
  })

  it('按像素下限钳制后，窄容器也不会落入死区', () => {
    // 1280 宽窗口减去 272px 侧栏 = 1008px 容器（实测区间）
    const containerWidth = 1008
    const ratio = clampChatSplitRatio(CHAT_SPLIT_MIN, containerWidth)
    const px = ratio * containerWidth
    expect(
      px,
      `容器 ${containerWidth}px 时，钳制后的宽度 ${px.toFixed(1)}px 不得小于 CSS min-width，否则拖动尾段无效`
    ).toBeGreaterThanOrEqual(CHAT_SPLIT_MIN_PX)
  })

  it('不带容器宽度调用时保持向后兼容（沿用比例下限）', () => {
    expect(clampChatSplitRatio(0.01)).toBe(CHAT_SPLIT_MIN)
    expect(clampChatSplitRatio(0.99)).toBe(CHAT_SPLIT_MAX)
    expect(clampChatSplitRatio(Number.NaN)).toBeLessThanOrEqual(CHAT_SPLIT_MAX)
  })

  it('像素下限不超过比例上限，避免窄窗口下无法拖动', () => {
    // 极小容器：像素下限会超过 65% 上限，此时应让像素下限优先，且结果不得反转
    const tinyWidth = 400
    const ratio = clampChatSplitRatio(CHAT_SPLIT_MIN, tinyWidth)
    expect(ratio).toBeGreaterThan(0)
    expect(ratio).toBeLessThanOrEqual(1)
    // 像素约束优先：320px / 400px = 0.8
    expect(ratio * tinyWidth).toBeGreaterThanOrEqual(CHAT_SPLIT_MIN_PX)
  })

  it('常见窗口宽度下钳制结果都与 CSS 渲染一致', () => {
    // 侧栏 272px；这些宽度覆盖 1280~2560 的常见显示器
    for (const windowWidth of [1280, 1366, 1440, 1536, 1600, 1920, 2560]) {
      const containerWidth = windowWidth - 272
      for (const requested of [0.01, 0.2, 0.25, 0.4, 0.65, 0.9]) {
        const ratio = clampChatSplitRatio(requested, containerWidth)
        const px = ratio * containerWidth
        expect(
          px,
          `窗口 ${windowWidth}px / 请求 ${requested} → ${px.toFixed(1)}px 小于 CSS min-width，会产生死区`
        ).toBeGreaterThanOrEqual(CHAT_SPLIT_MIN_PX - 0.5)
        expect(ratio).toBeLessThanOrEqual(1)
      }
    }
  })
})
