import { expect, it } from 'vitest'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { markdownToDocx, markdownToDocumentXml } from '../src/renderer/src/lib/docx-export'
import { htmlToMarkdown } from '../src/shared/html-to-md'

async function docxToHtml(data: ArrayBuffer): Promise<string> {
  const result = await mammoth.convertToHtml({ buffer: Buffer.from(data) } as Parameters<
    typeof mammoth.convertToHtml
  >[0])
  return result.value
}

it('打包出 .docx 必需部件，且 document.xml 合法', async () => {
  const docx = await markdownToDocx('# 标题')
  const zip = await JSZip.loadAsync(docx)
  expect(zip.file('word/document.xml')).not.toBeNull()
  expect(zip.file('word/styles.xml')).not.toBeNull()
  expect(zip.file('_rels/.rels')).not.toBeNull()
  expect(zip.file('[Content_Types].xml')).not.toBeNull()
  expect(zip.file('word/_rels/document.xml.rels')).not.toBeNull()
  const xml = await zip.file('word/document.xml')!.async('string')
  expect(xml).toContain('<w:body>')
  expect(xml).toContain('<w:sectPr>')
})

it('标题、段落、粗斜体、行内代码可被 mammoth 还原', async () => {
  const md = '# 标题\n\n正文 **加粗** 和 *斜体*，还有 `code`。'
  const html = await docxToHtml(await markdownToDocx(md))
  expect(html).toContain('<h1>标题</h1>')
  expect(html).toContain('<strong>加粗</strong>')
  expect(html).toContain('<em>斜体</em>')
  expect(html).toContain('code')
  expect(html).toContain('正文')
})

it('docx → markdown 能还原标题，可再次导出', async () => {
  const html = await docxToHtml(await markdownToDocx('# 标题\n\n段落文字'))
  const md = htmlToMarkdown(html)
  expect(md).toContain('# 标题')
  expect(md).toContain('段落文字')
  const again = await docxToHtml(await markdownToDocx(md))
  expect(again).toContain('<h1>标题</h1>')
  expect(again).toContain('段落文字')
})

it('列表、引用、代码块、表格、分隔线都有内容', async () => {
  const md = [
    '- 第一项',
    '- 第二项',
    '',
    '1. 甲',
    '2. 乙',
    '',
    '> 引用内容',
    '',
    '```',
    'const x = 1',
    '```',
    '',
    '| 列A | 列B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '---'
  ].join('\n')
  const html = await docxToHtml(await markdownToDocx(md))
  expect(html).toContain('第一项')
  expect(html).toContain('第二项')
  expect(html).toContain('1. 甲')
  expect(html).toContain('2. 乙')
  expect(html).toContain('引用内容')
  expect(html).toContain('const x = 1')
  expect(html).toContain('列A')
  expect(html).toContain('列B')
  expect(html).toContain('──────────')
})

it('XML 特殊字符被转义，往返不丢字', async () => {
  const md = 'a < b & c > d "引号" \'单引号\''
  const html = await docxToHtml(await markdownToDocx(md))
  expect(html).toContain('a &lt; b &amp; c &gt; d')
  expect(html).toContain('引号')
  expect(html).toContain('单引号')
  const xml = markdownToDocumentXml(md)
  expect(xml).toContain('a &lt; b &amp; c &gt; d &quot;引号&quot; &apos;单引号&apos;')
})

it('空内容生成合法文档', async () => {
  const docx = await markdownToDocx('')
  const html = await docxToHtml(docx)
  expect(html).not.toContain('<h1>')
  expect(docx.byteLength).toBeGreaterThan(0)
})

it('链接与图片生成占位文本', async () => {
  const html = await docxToHtml(
    await markdownToDocx('[链接](https://example.com) 文本\n\n![截图](./a.png)')
  )
  expect(html).toContain('链接')
  expect(html).toContain('https://example.com')
  expect(html).toContain('截图')
})
