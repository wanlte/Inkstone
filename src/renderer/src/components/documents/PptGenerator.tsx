import { useRef, useState } from 'react'
import type { AiPptOutline, AiPptSlide, AiUsage } from '@shared/types'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'
import { buildPptx, pptFileName } from '../../lib/ppt-export'

interface Props {
  onClose: () => void
}

/** AI 主题生成 PPT：主题 → 大纲 → 微调 → 导出 .pptx */
export function PptGenerator({ onClose }: Props): React.JSX.Element {
  const [topic, setTopic] = useState('')
  const [slideCount, setSlideCount] = useState(8)
  const [outline, setOutline] = useState<AiPptOutline | null>(null)
  const [generating, setGenerating] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [usage, setUsage] = useState<AiUsage | null>(null)
  const closeRef = useRef(false)

  const generate = async (): Promise<void> => {
    const value = topic.trim()
    if (!value) {
      setError('请输入演示主题')
      return
    }
    setGenerating(true)
    setError(null)
    setOutline(null)
    try {
      const result = await api.ai.generatePpt({ topic: value, slideCount })
      setOutline(result)
      setUsage(result.usage ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setGenerating(false)
    }
  }

  const updateTitle = (value: string): void => {
    setOutline((prev) => (prev ? { ...prev, title: value } : prev))
  }

  const updateSubtitle = (value: string): void => {
    setOutline((prev) => (prev ? { ...prev, subtitle: value } : prev))
  }

  const updateSlide = (index: number, patch: Partial<AiPptSlide>): void => {
    setOutline((prev) =>
      prev
        ? {
            ...prev,
            slides: prev.slides.map((slide, i) => (i === index ? { ...slide, ...patch } : slide))
          }
        : prev
    )
  }

  const updateBullet = (slideIndex: number, bulletIndex: number, value: string): void => {
    setOutline((prev) =>
      prev
        ? {
            ...prev,
            slides: prev.slides.map((slide, i) =>
              i === slideIndex
                ? {
                    ...slide,
                    bullets: slide.bullets.map((b, j) => (j === bulletIndex ? value : b))
                  }
                : slide
            )
          }
        : prev
    )
  }

  const addBullet = (slideIndex: number): void => {
    setOutline((prev) =>
      prev
        ? {
            ...prev,
            slides: prev.slides.map((slide, i) =>
              i === slideIndex ? { ...slide, bullets: [...slide.bullets, '新要点'] } : slide
            )
          }
        : prev
    )
  }

  const removeBullet = (slideIndex: number, bulletIndex: number): void => {
    setOutline((prev) =>
      prev
        ? {
            ...prev,
            slides: prev.slides.map((slide, i) =>
              i === slideIndex
                ? { ...slide, bullets: slide.bullets.filter((_, j) => j !== bulletIndex) }
                : slide
            )
          }
        : prev
    )
  }

  const exportPpt = async (): Promise<void> => {
    if (!outline) return
    setExporting(true)
    setError(null)
    try {
      const bytes = await buildPptx(outline)
      const rel = pptFileName(topic.trim() || outline.title)
      const result = await api.file.writeBinary(rel, bytes, null)
      if (result.status !== 'ok') throw new Error('保存冲突，请重试')
      await useVaultStore.getState().refreshTree()
      // 打开生成的 PPT
      await useDocStore.getState().openFile(rel)
      closeRef.current = true
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="pptgen-mask" onClick={onClose}>
      <div className="pptgen-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="pptgen-head">
          <div>
            <h2>AI 生成 PPT</h2>
            <p>输入主题，AI 生成大纲，微调后导出为 PowerPoint 文件</p>
          </div>
          <button className="pptgen-close" onClick={onClose}>×</button>
        </div>

        <div className="pptgen-body">
          {!outline && (
            <div className="pptgen-form">
              <label className="pptgen-label">演示主题</label>
              <input
                className="pptgen-input"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !generating) void generate()
                }}
                placeholder="例如：Spring Boot 后端分层架构实践"
                autoFocus
              />
              <label className="pptgen-label">
                期望页数 <span className="pptgen-count">{slideCount} 页</span>
              </label>
              <input
                className="pptgen-range"
                type="range"
                min={3}
                max={20}
                value={slideCount}
                onChange={(e) => setSlideCount(Number(e.target.value))}
              />
              <div className="pptgen-range-hint"><span>3 页</span><span>20 页</span></div>
              <button
                className="pptgen-primary"
                disabled={generating || !topic.trim()}
                onClick={() => void generate()}
              >
                {generating ? '正在生成大纲…' : '生成大纲'}
              </button>
              <p className="pptgen-tip">需要已配置 DeepSeek API Key；大纲生成后可在下一步逐字修改。</p>
            </div>
          )}

          {outline && (
            <div className="pptgen-outline">
              <div className="pptgen-section-title">演示文稿信息</div>
              <label className="pptgen-label">标题</label>
              <input className="pptgen-input" value={outline.title} onChange={(e) => updateTitle(e.target.value)} />
              <label className="pptgen-label">副标题</label>
              <input className="pptgen-input" value={outline.subtitle} onChange={(e) => updateSubtitle(e.target.value)} />

              <div className="pptgen-section-title">
                幻灯片（{outline.slides.length} 页）
                <button className="pptgen-link" onClick={() => { setOutline(null); setError(null) }}>重新生成</button>
              </div>

              {outline.slides.map((slide, i) => (
                <div className="pptgen-slide" key={i}>
                  <div className="pptgen-slide-head">
                    <span className="pptgen-slide-num">{i + 1}</span>
                    <input
                      className="pptgen-slide-title"
                      value={slide.title}
                      onChange={(e) => updateSlide(i, { title: e.target.value })}
                    />
                  </div>
                  <div className="pptgen-bullets">
                    {slide.bullets.map((bullet, j) => (
                      <div className="pptgen-bullet" key={j}>
                        <span className="pptgen-bullet-dot" />
                        <input value={bullet} onChange={(e) => updateBullet(i, j, e.target.value)} />
                        <button className="pptgen-bullet-del" onClick={() => removeBullet(i, j)} title="删除要点">×</button>
                      </div>
                    ))}
                    <button className="pptgen-add-bullet" onClick={() => addBullet(i)}>＋ 添加要点</button>
                  </div>
                </div>
              ))}

              {usage && (
                <p className="pptgen-usage">
                  本次消耗 {usage.promptTokens + usage.completionTokens} tokens
                </p>
              )}
            </div>
          )}

          {error && <div className="pptgen-error">{error}</div>}
        </div>

        <div className="pptgen-foot">
          <button onClick={onClose}>取消</button>
          {outline && (
            <button className="pptgen-primary" disabled={exporting} onClick={() => void exportPpt()}>
              {exporting ? '正在导出…' : '导出并打开 PPT'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
