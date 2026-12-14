import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const root = resolve(__dirname, '..')
const read = (rel: string): string => readFileSync(resolve(root, rel), 'utf8')

it('TocPanel 提供模式切换/生成/点击分发', () => {
  const src = read('src/renderer/src/components/toc/TocPanel.tsx')
  expect(src).toContain('buildTocViewRows')
  expect(src).toContain('dispatchTocJump')
  expect(src).toContain('AI 生成')
  expect(src).toContain('title={row.jumpable ? row.node.title : ')
})
