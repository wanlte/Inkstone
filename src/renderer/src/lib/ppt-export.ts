/** 用 pptxgenjs 把 AI 大纲导出为 .pptx（纯渲染端，无文件 IO） */
import pptxgen from 'pptxgenjs'
import type { AiPptOutline } from '@shared/types'

const THEME = {
  primary: '2F6690',
  accent: '1F4A6B',
  text: '1F242B',
  muted: '646E78',
  bg: 'F5F6F8'
}

/** 生成 PPTX，返回 ArrayBuffer */
export async function buildPptx(outline: AiPptOutline): Promise<ArrayBuffer> {
  const pptx = new pptxgen()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = '本地知识库'
  pptx.title = outline.title
  pptx.subject = outline.subtitle || 'AI 生成演示文稿'

  const W = 13.333
  const H = 7.5

  // 封面页
  const cover = pptx.addSlide()
  cover.background = { color: THEME.primary }
  cover.addShape(pptx.ShapeType.rect, {
    x: 0.8,
    y: 2.5,
    w: 0.12,
    h: 1.6,
    line: { color: THEME.accent },
    fill: { color: '8FBEE4' }
  })
  cover.addText(outline.title, {
    x: 1.1,
    y: 2.4,
    w: W - 2.2,
    h: 1.0,
    fontSize: 40,
    bold: true,
    color: 'FFFFFF',
    fontFace: 'Microsoft YaHei'
  })
  if (outline.subtitle) {
    cover.addText(outline.subtitle, {
      x: 1.1,
      y: 3.5,
      w: W - 2.2,
      h: 0.6,
      fontSize: 18,
      color: 'D6E6F2',
      fontFace: 'Microsoft YaHei'
    })
  }
  cover.addText('由本地知识库 AI 生成', {
    x: 1.1,
    y: 6.5,
    w: 6,
    h: 0.4,
    fontSize: 11,
    color: 'A9C6DB',
    fontFace: 'Microsoft YaHei'
  })

  // 内容页
  for (const slide of outline.slides) {
    const s = pptx.addSlide()
    s.background = { color: THEME.bg }
    // 顶部色带
    s.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: W,
      h: 0.14,
      line: { color: THEME.primary },
      fill: { color: THEME.primary }
    })
    // 标题
    s.addText(slide.title, {
      x: 0.7,
      y: 0.55,
      w: W - 1.4,
      h: 0.8,
      fontSize: 28,
      bold: true,
      color: THEME.primary,
      fontFace: 'Microsoft YaHei'
    })
    // 分隔线
    s.addShape(pptx.ShapeType.line, {
      x: 0.72,
      y: 1.5,
      w: W - 1.44,
      h: 0,
      line: { color: 'C9D0D8', width: 1 }
    })
    // 要点
    const bullets = slide.bullets.length > 0 ? slide.bullets : ['']
    const top = 1.85
    const availableH = H - top - 0.6
    const perItem = Math.min(0.9, availableH / bullets.length)
    const fontSize = bullets.length > 5 ? 16 : bullets.length > 3 ? 18 : 20
    bullets.forEach((bullet, i) => {
      const y = top + i * perItem
      s.addShape(pptx.ShapeType.ellipse, {
        x: 0.78,
        y: y + 0.12,
        w: 0.12,
        h: 0.12,
        line: { color: THEME.primary },
        fill: { color: THEME.primary }
      })
      s.addText(bullet, {
        x: 1.05,
        y,
        w: W - 1.8,
        h: perItem - 0.05,
        fontSize,
        color: THEME.text,
        fontFace: 'Microsoft YaHei',
        valign: 'middle',
        breakLine: false
      })
    })
    // 页码
    s.addText(String(outline.slides.indexOf(slide) + 1), {
      x: W - 1.2,
      y: H - 0.5,
      w: 0.6,
      h: 0.3,
      fontSize: 10,
      color: THEME.muted,
      align: 'right',
      fontFace: 'Microsoft YaHei'
    })
  }

  const output = await pptx.write({ outputType: 'arraybuffer' })
  return output as ArrayBuffer
}

/** 生成文件名：主题清洗 + 时间戳 */
export function pptFileName(topic: string): string {
  const stamp = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const suffix = `${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}`
  const clean = topic
    .trim()
    .replace(/[\\/:*?"<>|\r\n]/g, '')
    .slice(0, 24)
    .replace(/\s+/g, '-')
  return `${clean || 'AI演示文稿'}-${suffix}.pptx`
}
