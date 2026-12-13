import { expect, it, vi } from 'vitest'
import JSZip from 'jszip'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  create: vi.fn(),
  append: vi.fn(),
  tree: vi.fn()
}))

vi.mock('../src/renderer/src/api', () => ({
  api: {
    file: {
      readAny: mocks.readAny,
      create: mocks.create,
      systemFont: vi.fn(),
      createBinary: vi.fn(),
      read: vi.fn()
    },
    vault: { tree: mocks.tree },
    events: { append: mocks.append }
  }
}))

async function makePptx(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  const slide = (title: string, lines: string[]): string =>
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>` +
    [title, ...lines]
      .map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`)
      .join('') +
    `</p:spTree></p:cSld></p:sld>`
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  zip.file('ppt/slides/slide1.xml', slide('演示标题', ['要点 A', '要点 B']))
  zip.file('ppt/slides/slide2.xml', slide('第二页', ['内容 C']))
  return zip.generateAsync({ type: 'arraybuffer' })
}

import { pptToNote } from '../src/renderer/src/lib/tools/handlers/ppt-to-note'

it('PPT → md：写同目录笔记、含页标题与折扣说明、记事件', async () => {
  mocks.readAny.mockResolvedValue({ data: await makePptx(), rel: '资料/演示.pptx', mtime: 1, size: 1 })
  mocks.tree.mockResolvedValue([])
  mocks.create.mockResolvedValue({ rel: '资料/演示.md', content: '', mtime: 1 })
  mocks.append.mockResolvedValue(undefined)

  const outputs = await pptToNote('资料/演示.pptx', {})
  expect(outputs).toEqual(['资料/演示.md'])
  expect(mocks.create).toHaveBeenCalledTimes(1)
  const [rel, content] = mocks.create.mock.calls[0]
  expect(rel).toBe('资料/演示.md')
  expect(content).toContain('## 第 1 页')
  expect(content).toContain('只取文字')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})
