import { expect, it } from 'vitest'
import {
  parseContentOps,
  removeTextInRect,
  type PdfRect
} from '../src/renderer/src/lib/pdf-content-stream'

const RECT: PdfRect = { x: 70, y: 718, width: 40, height: 16 }

it('解析基本操作序列并带偏移', () => {
  const ops = parseContentOps('BT /F1 12 Tf 72 720 Td (Hello) Tj ET')
  expect(ops.map((o) => o.op)).toEqual(['BT', 'Tf', 'Td', 'Tj', 'ET'])
  const tj = ops.find((o) => o.op === 'Tj')
  expect(tj?.operands[0]).toEqual({ kind: 'string', bytes: 'Hello' })
})

it('命中 Tj 时移除原文并返回位置与样式', () => {
  const content = 'BT /F1 12 Tf 1 0 0 1 72 720 Tm (Hello) Tj ET'
  const result = removeTextInRect(content, RECT)
  expect(result.removed).toHaveLength(1)
  expect(result.content).not.toContain('(Hello)')
  expect(result.content).toContain('ET')
  expect(result.removed[0].originX).toBeCloseTo(72)
  expect(result.removed[0].originY).toBeCloseTo(720)
  expect(result.removed[0].fontSize).toBeCloseTo(12)
  expect(result.removed[0].rotation).toBeCloseTo(0)
})

it('未命中时返回原内容引用与空列表', () => {
  const content = 'BT /F1 12 Tf 72 720 Td (Hello) Tj ET'
  const result = removeTextInRect(content, { x: 300, y: 100, width: 40, height: 16 })
  expect(result.content).toBe(content)
  expect(result.removed).toEqual([])
})

it('命中 TJ 数组时删除文字并保留等宽 TJ 数字补偿', () => {
  const content = 'BT /F1 12 Tf 72 720 Td [(Hel) -20 (lo)] TJ ET'
  const result = removeTextInRect(content, RECT)
  expect(result.removed).toHaveLength(1)
  expect(result.content).not.toContain('(Hel)')
  expect(result.content).not.toContain('(lo)')
  // 原文 5 字节约 2.5em，补偿为 -2500 左右
  expect(result.content).toMatch(/\[-\d+\] TJ/)
})

it('跟随 cm 缩放换算字号与坐标', () => {
  const content = 'q 2 0 0 2 0 0 cm BT /F1 10 Tf 100 100 Td (Hi) Tj ET Q'
  const result = removeTextInRect(content, { x: 198, y: 198, width: 30, height: 20 })
  expect(result.removed).toHaveLength(1)
  expect(result.removed[0].originX).toBeCloseTo(200)
  expect(result.removed[0].originY).toBeCloseTo(200)
  expect(result.removed[0].fontSize).toBeCloseTo(20)
})

it('单引号操作符删除时保留换行 T*', () => {
  const content = "BT /F1 12 Tf 14 TL 72 720 Td (A) Tj (Hello) ' ET"
  const result = removeTextInRect(content, { x: 70, y: 702, width: 60, height: 13 })
  expect(result.removed).toHaveLength(1)
  expect(result.content).not.toContain("(Hello) '")
  expect(result.content).toContain('T*')
})

it('读取 rg 填充色', () => {
  const content = 'BT 0.2 0.4 0.6 rg /F1 12 Tf 72 720 Td (Hi) Tj ET'
  const result = removeTextInRect(content, RECT)
  expect(result.removed[0].color.r).toBeCloseTo(0.2)
  expect(result.removed[0].color.g).toBeCloseTo(0.4)
  expect(result.removed[0].color.b).toBeCloseTo(0.6)
})

it('跳过内联图片 BI/ID/EI 不误删其中的字节', () => {
  const content = 'q BI /W 1 /H 1 ID \u00ff\u0000 EI Q BT /F1 12 Tf 72 720 Td (Hi) Tj ET'
  const ops = parseContentOps(content)
  expect(ops.some((o) => o.op === 'BI')).toBe(true)
  expect(ops.filter((o) => o.op === 'Tj')).toHaveLength(1)
})
