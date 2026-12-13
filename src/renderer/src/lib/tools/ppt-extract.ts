/** A3：PPTX 文本提取（复用 PptViewer 已验证的 JSZip + a:t 解析） */
import JSZip from 'jszip'

export interface Slide {
  index: number
  title: string
  lines: string[]
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function parseSlideXml(xml: string): string[] {
  const paragraphs = xml.split(/<a:p[\s>]/).slice(1)
  const lines: string[] = []
  for (const para of paragraphs) {
    const texts = Array.from(para.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g))
      .map((m) => decodeXml(m[1]))
      .join('')
      .trim()
    if (texts) lines.push(texts)
  }
  return lines
}

function slideIndex(name: string): number {
  const match = name.match(/slide(\d+)\.xml$/i)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

export async function parsePptx(data: ArrayBuffer): Promise<Slide[]> {
  const zip = await JSZip.loadAsync(data.slice(0))
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => slideIndex(a) - slideIndex(b))
  const slides: Slide[] = []
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.file(slideFiles[i])!.async('string')
    const lines = parseSlideXml(xml)
    slides.push({
      index: i + 1,
      title: lines[0] ?? `幻灯片 ${i + 1}`,
      lines: lines.slice(lines[0] ? 1 : 0)
    })
  }
  return slides
}

export function slidesToMarkdown(slides: readonly Slide[]): string {
  const parts: string[] = []
  for (const slide of slides) {
    parts.push(`## 第 ${slide.index} 页 ${slide.title}`)
    for (const line of slide.lines) parts.push(`- ${line}`)
    parts.push('')
  }
  return parts.join('\n').trim()
}
