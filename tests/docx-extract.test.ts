import { expect, it } from 'vitest'
import JSZip from 'jszip'
import { docxToHtml } from '../src/renderer/src/lib/tools/docx-extract'

async function makeDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  )
  zip.file(
    'word/document.xml',
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>标题一</w:t></w:r></w:p><w:p><w:r><w:t>正文段落</w:t></w:r></w:p></w:body></w:document>'
  )
  return zip.generateAsync({ type: 'arraybuffer' })
}

it('mammoth 在 node/vitest 下用 buffer 选项提取 HTML', async () => {
  const html = await docxToHtml(await makeDocx())
  expect(html).toContain('标题一')
  expect(html).toContain('正文段落')
  expect(html).toContain('<h1>')
})
