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

it('格式工具条含目录下拉，且顶栏未被改动', () => {
  const toolbar = read('src/renderer/src/components/editor/FormatToolbar.tsx')
  expect(toolbar).toContain('tocMenuItems()')
  expect(toolbar).toContain('openTocDrawer')
  expect(toolbar).toContain('openTocAndGenerate')
  const topbar = read('src/renderer/src/components/layout/TopBar.tsx')
  expect(topbar).not.toContain('toc')
})

it('Markdown 编辑区右键含目录入口', () => {
  const src = read('src/renderer/src/components/editor/EditorPane.tsx')
  expect(src).toContain('onContextMenu')
  expect(src).toContain('tocMenuItems()')
  expect(src).toContain('openTocAndGenerate')
})

it('HTML 编辑区右键含目录入口', () => {
  const src = read('src/renderer/src/components/editor/HtmlFilePane.tsx')
  expect(src).toContain('onContextMenu')
  expect(src).toContain('tocMenuItems()')
  expect(src).toContain('openTocDrawer')
})

it('预览区注册锚点跳转', () => {
  const src = read('src/renderer/src/components/preview/PreviewPane.tsx')
  expect(src).toContain('installTocSlug')
  expect(src).toContain('previewAnchorBridge.register')
  expect(src).toContain('scrollIntoView')
})

it('Word 查看器注册锚点跳转', () => {
  const src = read('src/renderer/src/components/documents/WordViewer.tsx')
  expect(src).toContain('wordAnchorBridge.register')
  expect(src).toContain('injectHeadingIds')
  expect(src).toContain('scrollIntoView')
  expect(src).toContain('sandbox="allow-same-origin"')
  expect(src).not.toContain('allow-scripts')
})

it('PPT 查看器注册幻灯片跳转', () => {
  const src = read('src/renderer/src/components/documents/PptViewer.tsx')
  expect(src).toContain('pptSlideBridge.register')
  expect(src).toContain('toc-slide-')
  expect(src).toContain('scrollIntoView')
})

it('PDF 查看器注册页码跳转', () => {
  const src = read('src/renderer/src/components/documents/PdfViewer.tsx')
  expect(src).toContain('pdfPageBridge.register')
  expect(src).toContain('gotoRef.current(page)')
  expect(src).toContain('numPages')
})
