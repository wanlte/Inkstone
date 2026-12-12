import { useEffect, useState } from 'react'
import JSZip from 'jszip'
import { useDocStore } from '../../stores/docStore'

interface Props {
  data: ArrayBuffer
  docKey: string
}

interface Slide {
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

/** 提取 PPTX 幻灯片中的 a:t 文本，按段落（a:p）分组 */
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

async function parsePptx(data: ArrayBuffer): Promise<Slide[]> {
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

export function PptViewer({ data, docKey }: Props): React.JSX.Element {
  const [slides, setSlides] = useState<Slide[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const name = useDocStore.getState().path?.split('/').pop() ?? ''

  useEffect(() => {
    let alive = true
    setError(null)

    void parsePptx(data)
      .then((result) => {
        if (alive) setSlides(result)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err))
      })

    return () => {
      alive = false
    }
  }, [docKey])

  return (
    <div className="doc-viewer ppt-viewer">
      <div className="doc-toolbar">
        <span className="doc-toolbar-name" title={name}>
          {name}
        </span>
        <span className="spacer" />
        <span className="doc-toolbar-hint">
          PPT · {slides ? `${slides.length} 页文字内容` : '只读预览'}
        </span>
      </div>
      <div className="ppt-slides">
        {error && <div className="doc-error">PPT 解析失败：{error}</div>}
        {slides === null && !error && <div className="doc-loading">正在打开 PPT…</div>}
        {slides?.length === 0 && !error && (
          <div className="doc-error">该 PPT 没有可提取的文字（可能全部为图片）。</div>
        )}
        {slides?.map((slide) => (
          <section className="ppt-slide" key={slide.index}>
            <div className="ppt-slide-num">{slide.index}</div>
            <h3 className="ppt-slide-title">{slide.title}</h3>
            {slide.lines.length > 0 && (
              <ul className="ppt-slide-lines">
                {slide.lines.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
