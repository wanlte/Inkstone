import { useEffect, useState } from 'react'
import { useDocStore } from '../../stores/docStore'
import { parsePptx, type Slide } from '../../lib/tools/ppt-extract'
import { runTool } from '../../lib/tools/runner'
import { pptSlideBridge } from '../../lib/toc/toc-bridge'

interface Props {
  data: ArrayBuffer
  docKey: string
}

export function PptViewer({ data, docKey }: Props): React.JSX.Element {
  const [slides, setSlides] = useState<Slide[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const name = useDocStore.getState().path?.split('/').pop() ?? ''

  useEffect(
    () =>
      pptSlideBridge.register((index) => {
        const el = document.getElementById(`toc-slide-${index}`)
        if (!el) return false
        el.scrollIntoView({ block: 'start' })
        return true
      }),
    []
  )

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
        <button
          className="doc-tool-btn doc-tool-btn-text"
          title="抽取正文为 md 笔记（与右键工具一致）"
          disabled={!name}
          onClick={() => {
            const rel = useDocStore.getState().path
            if (!rel) return
            void import('../../lib/tools/handlers')
              .then(() => runTool(name.toLowerCase().endsWith('.docx') ? 'word-to-note' : 'ppt-to-note', rel, {}))
              .then((outputs) => {
                if (outputs[0]) void useDocStore.getState().openFile(outputs[0])
              })
              .catch((err: unknown) => {
                useDocStore.setState({ lastError: `转为笔记失败：${String(err)}` })
              })
          }}
        >
          转为笔记
        </button>
      </div>
      <div className="ppt-slides">
        {error && <div className="doc-error">PPT 解析失败：{error}</div>}
        {slides === null && !error && <div className="doc-loading">正在打开 PPT…</div>}
        {slides?.length === 0 && !error && (
          <div className="doc-error">该 PPT 没有可提取的文字（可能全部为图片）。</div>
        )}
        {slides?.map((slide) => (
          <section className="ppt-slide" id={`toc-slide-${slide.index}`} key={slide.index}>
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
