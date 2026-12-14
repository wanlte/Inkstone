/**
 * A4：Markdown → 最小可用 .docx（WPS 风格「改完直接存回 Word」）。
 * 用 markdown-it 解析、JSZip 打包 OOXML；只覆盖常用结构：
 * 标题 / 段落 / 粗体 / 斜体 / 删除线 / 行内代码 / 链接 / 图片占位 /
 * 无序与有序列表 / 引用 / 代码块 / 表格 / 分隔线。
 * 复杂 Word 排版（图片、批注、样式表）不会保留，由调用方提示用户。
 */
import MarkdownIt from 'markdown-it'
import type { Token } from 'markdown-it'
import JSZip from 'jszip'

const md = new MarkdownIt({ html: false, linkify: false, breaks: false })

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const R_NS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

const SECT_PR =
  '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
  '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>' +
  '</w:sectPr>'

const CONTENT_TYPES =
  XML_HEAD +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '</Types>'

const ROOT_RELS =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '</Relationships>'

const DOCUMENT_RELS =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>'

function headingStyle(id: number, size: number): string {
  return (
    `<w:style w:type="paragraph" w:styleId="Heading${id}">` +
    `<w:name w:val="heading ${id}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${id - 1}"/></w:pPr>` +
    `<w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>` +
    '</w:style>'
  )
}

const STYLES_XML =
  XML_HEAD +
  `<w:styles ${W_NS}>` +
  '<w:docDefaults>' +
  '<w:rPrDefault><w:rPr>' +
  '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/>' +
  '<w:sz w:val="22"/><w:szCs w:val="22"/>' +
  '<w:lang w:val="en-US" w:eastAsia="zh-CN"/>' +
  '</w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
  '</w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
  '<w:name w:val="Normal"/><w:qFormat/>' +
  '</w:style>' +
  headingStyle(1, 44) +
  headingStyle(2, 36) +
  headingStyle(3, 30) +
  headingStyle(4, 26) +
  headingStyle(5, 24) +
  headingStyle(6, 22) +
  '<w:style w:type="paragraph" w:styleId="CodeBlock">' +
  '<w:name w:val="Code Block"/><w:basedOn w:val="Normal"/>' +
  '<w:pPr><w:spacing w:after="40" w:line="280"/><w:shd w:val="clear" w:color="auto" w:fill="F5F7F9"/></w:pPr>' +
  '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Microsoft YaHei"/><w:sz w:val="20"/></w:rPr>' +
  '</w:style>' +
  '</w:styles>'

function escapeXml(text: string): string {
  return (
    text
      // XML 1.0 非法控制字符
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
  )
}

interface RunFormat {
  bold?: boolean
  italic?: boolean
  strike?: boolean
  code?: boolean
}

function run(text: string, fmt: RunFormat = {}): string {
  if (!text) return ''
  const props: string[] = []
  if (fmt.code) props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Microsoft YaHei"/>')
  if (fmt.bold) props.push('<w:b/>')
  if (fmt.italic) props.push('<w:i/>')
  if (fmt.strike) props.push('<w:strike/>')
  const rPr = props.length > 0 ? `<w:rPr>${props.join('')}</w:rPr>` : ''
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`
}

/** 把一个 inline token 转成一批 run（支持粗体/斜体/删除线/行内代码/链接/图片占位） */
function inlineXml(token: Token | undefined): string {
  if (!token) return ''
  if (!token.children) return run(token.content)
  let xml = ''
  let bold = false
  let italic = false
  let strike = false
  let link: string | null = null
  for (const child of token.children) {
    switch (child.type) {
      case 'text':
        xml += run(child.content, { bold, italic, strike })
        break
      case 'strong_open':
        bold = true
        break
      case 'strong_close':
        bold = false
        break
      case 'em_open':
        italic = true
        break
      case 'em_close':
        italic = false
        break
      case 's_open':
        strike = true
        break
      case 's_close':
        strike = false
        break
      case 'code_inline':
        xml += run(child.content, { code: true })
        break
      case 'softbreak':
        xml += run(' ')
        break
      case 'hardbreak':
        xml += '<w:r><w:br/></w:r>'
        break
      case 'link_open': {
        const href = child.attrGet('href')
        link = href === null || href === undefined ? '' : String(href)
        break
      }
      case 'link_close':
        if (link) xml += run(` (${link})`, { italic: true })
        link = null
        break
      case 'image': {
        const alt = child.content.trim()
        xml += run(alt ? `[图片：${alt}]` : '[图片]', { italic: true })
        break
      }
      default:
        if (child.content) xml += run(child.content, { bold, italic, strike })
    }
  }
  return xml
}

function inlineText(token: Token | undefined): string {
  if (!token) return ''
  const raw = token.children
    ? token.children
        .map((child) => (child.type === 'softbreak' || child.type === 'hardbreak' ? ' ' : child.content))
        .join('')
    : token.content
  return raw.replace(/\s+/g, ' ').trim()
}

interface ParagraphOptions {
  style?: string
  indent?: number
}

function paragraph(runsXml: string, options: ParagraphOptions = {}): string {
  const pPr: string[] = []
  if (options.style) pPr.push(`<w:pStyle w:val="${escapeXml(options.style)}"/>`)
  if (options.indent) pPr.push(`<w:ind w:left="${options.indent}"/>`)
  return `<w:p>${pPr.length > 0 ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''}${runsXml}</w:p>`
}

/** 生成 word/document.xml 的完整内容（导出给测试用） */
export function markdownToDocumentXml(markdown: string): string {
  const tokens = md.parse(markdown, {})
  const body: string[] = []
  const listStack: { ordered: boolean; counter: number }[] = []
  let blockquoteDepth = 0
  let pendingPrefix = ''
  let tableRow: string[] | null = null

  const takePrefix = (): string => {
    const prefix = pendingPrefix
    pendingPrefix = ''
    return prefix
  }

  const emitInlineParagraph = (inline: Token | undefined): void => {
    const prefix = takePrefix()
    const quote = '> '.repeat(blockquoteDepth)
    const leading = `${quote}${prefix}`
    const runs = (leading ? run(leading) : '') + inlineXml(inline)
    const indent = listStack.length * 360 + blockquoteDepth * 360
    body.push(paragraph(runs, { indent: indent || undefined }))
  }

  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]
    switch (t.type) {
      case 'heading_open': {
        const level = Math.min(6, Math.max(1, Number(t.tag.slice(1)) || 1))
        const inline = tokens[i + 1]
        const prefix = takePrefix()
        const runs = (prefix ? run(prefix) : '') + inlineXml(inline)
        body.push(paragraph(runs, { style: `Heading${level}` }))
        i += 3
        continue
      }
      case 'paragraph_open': {
        const inline = tokens[i + 1]
        if (inline && inline.type === 'inline') {
          emitInlineParagraph(inline)
          i += 3
          continue
        }
        i += 1
        continue
      }
      case 'bullet_list_open':
        listStack.push({ ordered: false, counter: 0 })
        i += 1
        continue
      case 'ordered_list_open': {
        const start = Number(t.attrGet('start') ?? 1)
        listStack.push({ ordered: true, counter: Number.isFinite(start) && start > 0 ? start - 1 : 0 })
        i += 1
        continue
      }
      case 'bullet_list_close':
      case 'ordered_list_close':
        listStack.pop()
        i += 1
        continue
      case 'list_item_open': {
        const top = listStack[listStack.length - 1]
        if (top) {
          top.counter += 1
          pendingPrefix = top.ordered ? `${top.counter}. ` : '• '
        }
        i += 1
        continue
      }
      case 'list_item_close':
        pendingPrefix = ''
        i += 1
        continue
      case 'blockquote_open':
        blockquoteDepth += 1
        i += 1
        continue
      case 'blockquote_close':
        blockquoteDepth = Math.max(0, blockquoteDepth - 1)
        i += 1
        continue
      case 'fence':
      case 'code_block': {
        const lines = t.content.replace(/\n$/, '').split('\n')
        for (const line of lines) {
          body.push(paragraph(line ? run(line, { code: true }) : '', { style: 'CodeBlock', indent: 360 }))
        }
        i += 1
        continue
      }
      case 'html_block': {
        for (const line of t.content.trim().split('\n')) {
          if (line.trim()) body.push(paragraph(run(line.trim())))
        }
        i += 1
        continue
      }
      case 'hr':
        body.push(paragraph(run('──────────')))
        i += 1
        continue
      case 'tr_open':
        tableRow = []
        i += 1
        continue
      case 'th_open':
      case 'td_open': {
        const next = tokens[i + 1]
        const inline = next && next.type === 'inline' ? next : undefined
        tableRow?.push(inlineText(inline))
        i += inline ? 3 : 2
        continue
      }
      case 'tr_close':
        if (tableRow && tableRow.length > 0) body.push(paragraph(run(tableRow.join(' | '))))
        tableRow = null
        i += 1
        continue
      default:
        i += 1
    }
  }

  const content = body.length > 0 ? body.join('') : '<w:p/>'
  return `${XML_HEAD}<w:document ${W_NS} ${R_NS}><w:body>${content}${SECT_PR}</w:body></w:document>`
}

/** Markdown → .docx 二进制 */
export async function markdownToDocx(markdown: string): Promise<ArrayBuffer> {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', CONTENT_TYPES)
  zip.file('_rels/.rels', ROOT_RELS)
  zip.file('word/document.xml', markdownToDocumentXml(markdown))
  zip.file('word/styles.xml', STYLES_XML)
  zip.file('word/_rels/document.xml.rels', DOCUMENT_RELS)
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
}
