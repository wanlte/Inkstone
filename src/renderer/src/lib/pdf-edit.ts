/**
 * PDF 编辑操作集合（纯函数，全部在渲染进程完成）。
 * 每个函数接收原始 ArrayBuffer，返回编辑后的新 ArrayBuffer，不修改入参。
 */
import fontkit from '@pdf-lib/fontkit'
import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFPage,
  PDFRawStream,
  PDFStream,
  PDFTextField,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  rgb
} from 'pdf-lib'
import { removeTextInRect, type PdfRect, type RemovedSpan } from './pdf-content-stream'

/** 编辑操作的结果，带一个人类可读的说明 */
export interface PdfEditResult {
  data: ArrayBuffer
  message: string
}

async function loadPdf(data: ArrayBuffer): Promise<PDFDocument> {
  // slice 保证不修改传入的底层 buffer（pdfjs 可能仍持有引用）
  const doc = await PDFDocument.load(data.slice(0), { ignoreEncryption: true })
  // 注册 fontkit，否则嵌入自定义字体（中文改写）会失败
  doc.registerFontkit(fontkit)
  return doc
}

async function finish(doc: PDFDocument, message: string): Promise<PdfEditResult> {
  const bytes = await doc.save()
  const out = new Uint8Array(bytes.byteLength)
  out.set(bytes)
  return { data: out.buffer, message }
}

/** 旋转指定页（pageIndex 从 0 开始），delta 为 90 的倍数 */
export async function rotatePage(
  data: ArrayBuffer,
  pageIndex: number,
  delta: number
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const pages = doc.getPages()
  if (pageIndex < 0 || pageIndex >= pages.length) throw new Error('页码无效')
  const current = pages[pageIndex].getRotation().angle
  pages[pageIndex].setRotation(degrees(current + delta))
  return finish(doc, `已旋转第 ${pageIndex + 1} 页`)
}

/** 删除指定页（传页码数组，从 0 开始），自动降序删除避免索引错位 */
export async function deletePages(
  data: ArrayBuffer,
  indices: number[]
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const pages = doc.getPages()
  const unique = [...new Set(indices)].filter((i) => i >= 0 && i < pages.length).sort((a, b) => b - a)
  if (unique.length === 0) throw new Error('未选择要删除的页面')
  if (unique.length >= pages.length) throw new Error('不能删除全部页面')
  for (const index of unique) doc.removePage(index)
  return finish(doc, `已删除 ${unique.length} 页`)
}

/** 上移或下移一页：通过重排 page tree 的 Kids 顺序实现 */
export async function movePage(
  data: ArrayBuffer,
  pageIndex: number,
  direction: 'up' | 'down'
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const pages = doc.getPages()
  const target = direction === 'up' ? pageIndex - 1 : pageIndex + 1
  if (pageIndex < 0 || pageIndex >= pages.length || target < 0 || target >= pages.length) {
    throw new Error('页面已经在边界，无法继续移动')
  }
  // 直接交换 page tree 根节点 Kids 数组中的两项来重排页面
  const pagesDict = doc.catalog.lookup(PDFName.of('Pages'), PDFDict)
  const kids = pagesDict.lookup(PDFName.of('Kids'), PDFArray)
  const sourceRef = kids.get(pageIndex)
  const targetRef = kids.get(target)
  kids.set(pageIndex, targetRef)
  kids.set(target, sourceRef)
  return finish(doc, `已将第 ${pageIndex + 1} 页${direction === 'up' ? '上移' : '下移'}`)
}

/** 提取指定页面为新 PDF */
export async function extractPages(
  data: ArrayBuffer,
  indices: number[]
): Promise<PdfEditResult> {
  const src = await loadPdf(data)
  const pages = src.getPages()
  const unique = indices.filter((i) => i >= 0 && i < pages.length).sort((a, b) => a - b)
  if (unique.length === 0) throw new Error('未选择要提取的页面')
  const doc = await PDFDocument.create()
  const copied = await doc.copyPages(src, unique)
  for (const page of copied) doc.addPage(page)
  return finish(doc, `已提取 ${unique.length} 页为新文档`)
}

/** 把另一个 PDF 合并到当前文档末尾（或指定位置之后） */
export async function mergePdf(
  data: ArrayBuffer,
  extra: ArrayBuffer,
  insertAfter: number | null = null
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const src = await loadPdf(extra)
  const copied = await doc.copyPages(src, src.getPageIndices())
  let insertIndex = insertAfter === null ? doc.getPageCount() : insertAfter + 1
  for (const page of copied) {
    doc.insertPage(insertIndex, page)
    insertIndex += 1
  }
  return finish(doc, `已合并 ${copied.length} 页`)
}

/** 每一页添加文字水印 */
export async function addWatermark(
  data: ArrayBuffer,
  text: string,
  options: { opacity?: number; fontSize?: number; color?: string } = {}
): Promise<PdfEditResult> {
  const content = text.trim()
  if (!content) throw new Error('水印文字不能为空')
  const doc = await loadPdf(data)
  const opacity = Math.min(1, Math.max(0.05, options.opacity ?? 0.18))
  const fontSize = Math.min(96, Math.max(12, options.fontSize ?? 42))
  const font = await doc.embedFont(STANDARD_FONT)
  const pages = doc.getPages()
  for (const page of pages) {
    const { width, height } = page.getSize()
    const textWidth = font.widthOfTextAtSize(content, fontSize)
    page.drawText(content, {
      x: (width - textWidth) / 2,
      y: height / 2,
      size: fontSize,
      font,
      color: rgb(0.5, 0.5, 0.5),
      opacity,
      rotate: degrees(30)
    })
  }
  return finish(doc, `已在 ${pages.length} 页添加水印`)
}

/** 在指定页画高亮/批注矩形。坐标为 PDF 点数（左下原点） */
export async function addHighlight(
  data: ArrayBuffer,
  pageIndex: number,
  rect: { x: number; y: number; width: number; height: number },
  color: 'yellow' | 'green' | 'blue' | 'red' = 'yellow'
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const pages = doc.getPages()
  if (pageIndex < 0 || pageIndex >= pages.length) throw new Error('页码无效')
  const palette = {
    yellow: rgb(1, 0.92, 0.35),
    green: rgb(0.55, 0.9, 0.6),
    blue: rgb(0.55, 0.78, 1),
    red: rgb(1, 0.6, 0.6)
  }
  pages[pageIndex].drawRectangle({
    x: rect.x,
    y: rect.y,
    width: Math.max(2, rect.width),
    height: Math.max(2, rect.height),
    color: palette[color],
    opacity: 0.4,
    borderColor: palette[color],
    borderWidth: 0.5
  })
  return finish(doc, `已在第 ${pageIndex + 1} 页添加高亮`)
}

/** 填写 AcroForm 表单域 */
export async function fillForm(
  data: ArrayBuffer,
  values: Record<string, string>
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const form = doc.getForm()
  const fields = form.getFields()
  let filled = 0
  for (const field of fields) {
    const name = field.getName()
    if (!(name in values)) continue
    const value = values[name]
    try {
      if (field instanceof PDFTextField) {
        field.setText(value)
        filled += 1
      } else if (field instanceof PDFCheckBox) {
        if (value === 'true' || value === '1' || value === 'yes') field.check()
        else field.uncheck()
        filled += 1
      } else if (field instanceof PDFDropdown) {
        field.select(value)
        filled += 1
      }
    } catch {
      // 单个字段类型不匹配时跳过
    }
  }
  if (filled === 0) throw new Error('未找到可填写的表单域（该 PDF 可能没有表单）')
  return finish(doc, `已填写 ${filled} 个表单域`)
}

/** 列出表单域名，供 UI 展示 */
export async function listFormFields(data: ArrayBuffer): Promise<Array<{ name: string; type: string }>> {
  const doc = await loadPdf(data)
  const form = doc.getForm()
  return form.getFields().map((field) => ({
    name: field.getName(),
    type: field.constructor.name.replace('PDF', '').replace('Field', '')
  }))
}

/* ------------------------------------------------------------------ */
/* PDF 内容流真覆盖（WPS「直接改字」式）                                 */
/* ------------------------------------------------------------------ */

/** 把内容流解码为二进制；不支持的编码或损坏返回 null（调用方回退遮盖写入） */
function decodePdfStream(stream: PDFStream): Uint8Array | null {
  if (!(stream instanceof PDFRawStream)) return null
  try {
    return decodePDFRawStream(stream).decode()
  } catch {
    return null
  }
}

/** 按 1:1 字节映射转成字符串，保证改写后的内容流字节不丢失 */
function bytesToLatin1(bytes: Uint8Array): string {
  const CHUNK = 0x8000
  let out = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK)
    out += String.fromCharCode.apply(null, Array.from(slice))
  }
  return out
}

function latin1ToBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xff
  return out
}

/** 读取页面完整内容流（多个流按顺序拼接）；任何一段无法解码时返回 null */
function readPageContent(page: PDFPage): string | null {
  const contents = page.node.Contents()
  if (!contents) return ''
  const streams: PDFStream[] = []
  if (contents instanceof PDFArray) {
    for (const item of contents.asArray()) {
      const resolved = page.doc.context.lookup(item)
      if (resolved instanceof PDFStream) streams.push(resolved)
    }
  } else if (contents instanceof PDFStream) {
    streams.push(contents)
  }
  let text = ''
  for (const stream of streams) {
    const bytes = decodePdfStream(stream)
    if (!bytes) return null
    text += `${bytesToLatin1(bytes)}\n`
  }
  return text
}

/**
 * 尝试从内容流中真正删除矩形内的原始文字。
 * 命中时把页面 Contents 换成清理后的单一 Flate 流，并返回原始文字的位置/样式，
 * 供调用方在原位写入新文字；未命中或无法解码时返回 null（调用方走遮盖回退）。
 */
function eraseOriginalText(page: PDFPage, rect: PdfRect): RemovedSpan[] | null {
  const content = readPageContent(page)
  if (content === null) return null
  const result = removeTextInRect(content, rect)
  if (result.removed.length === 0) return null
  const stream = page.doc.context.flateStream(latin1ToBytes(result.content))
  const ref = page.doc.context.register(stream)
  // 始终写成数组：page.node.normalized 可能已置位，addContentStream 会直接 push 数组
  page.node.set(PDFName.of('Contents'), page.doc.context.obj([ref]))
  return result.removed
}

/**
 * 覆盖式改写：
 * 1) 首选从页面内容流中真正删除框选范围内的原文字（WPS「直接改字」式），
 *    在原位置按原字号 / 颜色 / 旋转写入新文字，不留白块；
 * 2) 若内容流中找不到可定位文字（扫描件、图片、Form XObject 等），回退为
 *    背景色遮盖 + 写入新文字。
 * fontBytes 必须是 TTF（中文需系统字体），坐标原点在左下。
 */
export async function replaceText(
  data: ArrayBuffer,
  pageIndex: number,
  rect: { x: number; y: number; width: number; height: number },
  replacement: string,
  fontBytes: ArrayBuffer | null,
  options: { fontSize?: number; background?: string } = {}
): Promise<PdfEditResult> {
  const text = replacement.trim()
  if (!text) throw new Error('替换文字不能为空')
  const doc = await loadPdf(data)
  const pages = doc.getPages()
  if (pageIndex < 0 || pageIndex >= pages.length) throw new Error('页码无效')
  const font = fontBytes
    ? await doc.embedFont(fontBytes, { subset: true })
    : await doc.embedFont(STANDARD_FONT)
  const page = pages[pageIndex]
  const fallbackSize = Math.min(48, Math.max(6, options.fontSize ?? Math.min(rect.height * 0.8, 14)))

  const removed = eraseOriginalText(page, rect)
  if (removed) {
    const anchor = removed[0]
    const preferred = options.fontSize ?? (anchor.fontSize > 0 ? anchor.fontSize : fallbackSize)
    let fontSize = Math.min(48, Math.max(6, preferred))
    // 新文字过长时缩到选框宽度内，避免盖住右侧内容
    const maxWidth = Math.max(rect.width, 4)
    const naturalWidth = font.widthOfTextAtSize(text, fontSize)
    if (naturalWidth > maxWidth) {
      fontSize = Math.max(6, fontSize * (maxWidth / naturalWidth))
    }
    const rotation = Math.abs(anchor.rotation) > 0.01 ? (anchor.rotation * 180) / Math.PI : 0
    page.drawText(text, {
      x: anchor.originX,
      y: anchor.originY,
      size: fontSize,
      font,
      color: rgb(anchor.color.r, anchor.color.g, anchor.color.b),
      ...(rotation !== 0 ? { rotate: degrees(rotation) } : {})
    })
    return finish(doc, `已改写第 ${pageIndex + 1} 页的一处文字（原内容已从内容流移除）`)
  }

  // 回退：扫描件 / 文字在 XObject 内等无法从内容流定位的情况，用背景色遮盖
  const fontSize = fallbackSize
  const bg = parseHexColor(options.background ?? '#FFFFFF')
  page.drawRectangle({
    x: rect.x,
    y: rect.y,
    width: Math.max(4, rect.width),
    height: Math.max(4, rect.height),
    color: bg
  })
  page.drawText(text, {
    x: rect.x + 1,
    y: rect.y + Math.max(2, (rect.height - fontSize) / 2),
    size: fontSize,
    font,
    color: rgb(0.1, 0.1, 0.1)
  })
  return finish(doc, `已改写第 ${pageIndex + 1} 页的一处文字（未定位到可删除的原文，已用背景遮盖）`)
}

function parseHexColor(hex: string): ReturnType<typeof rgb> {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return rgb(1, 1, 1)
  const value = parseInt(match[1], 16)
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

/** C2：添加页码。产物由调用方新建写盘，不覆盖原文件（Q1/Q3） */
export interface PageNumberOptions {
  fontBytes?: ArrayBuffer | null
  start?: number
  skipFirst?: boolean
  position?: 'bottom-center' | 'bottom-right'
  fontSize?: number
}

export async function addPageNumbers(
  data: ArrayBuffer,
  options: PageNumberOptions
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const font = options.fontBytes
    ? await doc.embedFont(options.fontBytes, { subset: true })
    : await doc.embedFont(STANDARD_FONT)
  const fontSize = Math.min(36, Math.max(6, options.fontSize ?? 10))
  const start = Math.max(1, Math.floor(options.start ?? 1))
  let printed = 0
  for (const [index, page] of doc.getPages().entries()) {
    if (options.skipFirst && index === 0) continue
    const label = String(start + index)
    const { width, height } = page.getSize()
    const textWidth = font.widthOfTextAtSize(label, fontSize)
    const x = options.position === 'bottom-right' ? width - 32 - textWidth : (width - textWidth) / 2
    if (x < 0) throw new Error('页面过窄，无法添加页码')
    page.drawText(label, {
      x,
      y: Math.max(12, height * 0.04),
      size: fontSize,
      font,
      color: rgb(0.35, 0.35, 0.35)
    })
    printed += 1
  }
  if (printed === 0) throw new Error('没有需要添加页码的页面')
  return finish(doc, `已在 ${printed} 页添加页码`)
}

const STANDARD_FONT = StandardFonts.Helvetica
