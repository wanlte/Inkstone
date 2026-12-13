import { expect, it } from 'vitest'
import JSZip from 'jszip'
import { parsePptx, slidesToMarkdown } from '../src/renderer/src/lib/tools/ppt-extract'

async function makePptx(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  const slide = (title: string, lines: string[]): string =>
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>` +
    [title, ...lines]
      .map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`)
      .join('') +
    `</p:spTree></p:cSld></p:sld>`
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  zip.file('ppt/slides/slide1.xml', slide('第一页标题', ['要点 A', '要点 B']))
  zip.file('ppt/slides/slide2.xml', slide('第二页', ['内容 C']))
  zip.file('ppt/slides/slide10.xml', slide('第十页', ['内容 J']))
  return zip.generateAsync({ type: 'arraybuffer' })
}

it('按数字顺序解析幻灯片，不按文件名字典序', async () => {
  const slides = await parsePptx(await makePptx())
  expect(slides.map((s) => s.index)).toEqual([1, 2, 3])
  expect(slides[0].title).toBe('第一页标题')
  expect(slides[0].lines).toEqual(['要点 A', '要点 B'])
})

it('输出「## 第 N 页」+ 要点列表', async () => {
  const md = slidesToMarkdown(await parsePptx(await makePptx()))
  expect(md).toContain('## 第 1 页 第一页标题')
  expect(md).toContain('- 要点 A')
  expect(md).toContain('## 第 3 页 第十页')
})
