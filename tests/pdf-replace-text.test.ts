import { expect, it } from 'vitest'
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  PDFStream,
  StandardFonts,
  decodePDFRawStream
} from 'pdf-lib'
import { replaceText } from '../src/renderer/src/lib/pdf-edit'

async function makeTextPdf(text: string): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 400])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  page.drawText(text, { x: 50, y: 300, size: 12, font })
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/** 解码页面所有内容流拼成的文本（测试辅助） */
async function pageContent(data: ArrayBuffer): Promise<string> {
  const doc = await PDFDocument.load(data)
  const page = doc.getPages()[0]
  const contents = page.node.Contents()
  const streams: PDFStream[] = []
  if (contents instanceof PDFArray) {
    for (const item of contents.asArray()) {
      const resolved = doc.context.lookup(item)
      if (resolved instanceof PDFStream) streams.push(resolved)
    }
  } else if (contents instanceof PDFStream) {
    streams.push(contents)
  }
  let text = ''
  for (const stream of streams) {
    if (stream instanceof PDFRawStream) {
      text += `${new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())}\n`
    }
  }
  return text
}

function hexOf(text: string): string {
  return [...text].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
}

it('文本型 PDF：改写时先从内容流移除原文，不留白色遮盖块', async () => {
  const original = await makeTextPdf('Hello')
  const result = await replaceText(
    original,
    0,
    { x: 48, y: 298, width: 40, height: 16 },
    'World',
    null
  )
  expect(result.message).toContain('内容流移除')
  const content = await pageContent(result.data)
  const lower = content.toLowerCase()
  // 原文字（Hello 的十六进制编码与字面量）不再存在
  expect(lower).not.toContain(`<${hexOf('Hello')}>`)
  expect(content).not.toContain('(Hello)')
  // 新文字已写入，且没有白色填充矩形（无 "1 1 1 rg" 的矩形遮盖）
  expect(lower).toContain(`<${hexOf('World')}>`)
  expect(content).not.toMatch(/1 1 1 rg[\s\S]*?\bre\b/)
})

it('无文字 PDF（扫描件/图片）回退为背景遮盖写入', async () => {
  const doc = await PDFDocument.create()
  doc.addPage([400, 400])
  const bytes = await doc.save()
  const original = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer
  const result = await replaceText(
    original,
    0,
    { x: 48, y: 298, width: 40, height: 16 },
    'Note',
    null
  )
  expect(result.message).toContain('背景遮盖')
  const content = await pageContent(result.data)
  // 画了白色矩形（1 1 1 rg ... re ... f）并写了新文字
  expect(content).toMatch(/1 1 1 rg/)
  expect(content.toLowerCase()).toContain(`<${hexOf('Note')}>`)
})
