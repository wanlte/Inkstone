/** 本地标题解析：输出带行号/锚点的 TocNode（纯函数，node 可测） */
import { buildTocTree, slugify, type TocNode, type TocTarget } from './toc-model'

export interface RawHeading {
  title: string
  level: number
  target: TocTarget
}

const MD_HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/

export function parseMarkdownHeadings(text: string): RawHeading[] {
  const out: RawHeading[] = []
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const m = MD_HEADING.exec(lines[i])
    if (!m) continue
    out.push({
      title: m[2].trim(),
      level: m[1].length,
      target: { kind: 'line', line: i + 1, slug: slugify(m[2]) }
    })
  }
  return out
}

const HTML_HEADING = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi

/** 去标签 + 解码 HTML 实体；目录侧与 Word 注入侧共用这一份实现 */
export function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
}

export function parseHtmlHeadings(html: string, withLine: boolean): RawHeading[] {
  const out: RawHeading[] = []
  const re = new RegExp(HTML_HEADING.source, HTML_HEADING.flags)
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    const title = stripTags(m[2])
    if (!title) continue
    const slug = slugify(title)
    const target: TocTarget = withLine
      ? { kind: 'line', line: html.slice(0, m.index).split(/\r?\n/).length, slug }
      : { kind: 'anchor', slug }
    out.push({ title, level: Number(m[1]), target })
  }
  return out
}

export function markdownToToc(text: string): TocNode[] {
  return buildTocTree(parseMarkdownHeadings(text), 'local')
}

export function htmlSourceToToc(text: string): TocNode[] {
  return buildTocTree(parseHtmlHeadings(text, true), 'local')
}

export function docxHtmlToToc(html: string): TocNode[] {
  return buildTocTree(parseHtmlHeadings(html, false), 'local')
}

export function slidesToToc(slides: readonly { index: number; title: string }[]): TocNode[] {
  return buildTocTree(
    slides.map((s) => ({ title: s.title, level: 1, target: { kind: 'slide' as const, index: s.index } })),
    'local'
  )
}
