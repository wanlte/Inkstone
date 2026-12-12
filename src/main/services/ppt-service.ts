import { readTextFile, resolveInsideVault } from '../lib/fs-utils'
import { isManagedFile } from '../../shared/app-files'
import type {
  AiPptOutline,
  AiPptRequest,
  AiPptSlide,
  AiUsage
} from '../../shared/types'
import { extractApiError, type AiChatConfig } from './ai-service'
import { recordRawUsage } from './usage-service'
import { vaultService } from './vault-service'

const PPT_TIMEOUT_MS = 180000
const MAX_SOURCE_NOTES = 8
const MAX_SOURCE_CHARS = 16000

const PPT_SYSTEM_PROMPT = `你是演示文稿策划助手。根据用户主题生成一份结构清晰的 PPT 大纲。

要求：
1. 使用简体中文；标题简洁有力，要点简短（每条不超过 30 字）。
2. 第一页是封面（title 为主题，bullets 可为空或一句副标题）；其余页每页围绕一个子主题，2-5 条要点。
3. 只输出一个 JSON 对象，不要输出任何解释文字或 Markdown 代码块。

JSON 结构：
{
  "title": "演示文稿主标题",
  "subtitle": "一句话副标题",
  "slides": [
    {"title": "第1页标题", "bullets": ["要点1", "要点2"]},
    {"title": "第2页标题", "bullets": ["要点1", "要点2", "要点3"]}
  ]
}`

function parsePptOutline(raw: string): Omit<AiPptOutline, 'usage'> {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('AI 返回内容不是有效 JSON，请重试')

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('AI 返回的 JSON 解析失败，请重试')
  }

  const record = parsed as Record<string, unknown>
  const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : 'AI 演示文稿'
  const subtitle = typeof record.subtitle === 'string' ? record.subtitle.trim() : ''

  const rawSlides = Array.isArray(record.slides) ? record.slides : []
  const slides: AiPptSlide[] = []
  for (const item of rawSlides) {
    const slideRecord = item as Record<string, unknown>
    const slideTitle =
      typeof slideRecord.title === 'string' && slideRecord.title.trim()
        ? slideRecord.title.trim()
        : `第 ${slides.length + 1} 页`
    const bullets = Array.isArray(slideRecord.bullets)
      ? slideRecord.bullets
          .filter((bullet): bullet is string => typeof bullet === 'string' && Boolean(bullet.trim()))
          .map((bullet) => bullet.trim())
          .slice(0, 6)
      : []
    slides.push({ title: slideTitle, bullets })
  }

  if (slides.length === 0) throw new Error('AI 没有返回有效的幻灯片内容，请重试')
  return { title, subtitle, slides }
}

export async function generatePptOutline(
  config: AiChatConfig,
  request: AiPptRequest
): Promise<AiPptOutline> {
  const topic = typeof request.topic === 'string' ? request.topic.trim().slice(0, 200) : ''
  if (!topic) throw new Error('请先输入演示主题')

  const slideCount = Math.min(20, Math.max(3, Math.floor(request.slideCount) || 8))
  const root = vaultService.currentRoot

  // 可选：从知识库笔记汲取素材
  const noteParts: string[] = []
  if (root && Array.isArray(request.paths) && request.paths.length > 0) {
    let budget = MAX_SOURCE_CHARS
    for (const rel of request.paths.slice(0, MAX_SOURCE_NOTES)) {
      if (budget <= 0 || typeof rel !== 'string' || isManagedFile(rel)) continue
      try {
        const content = await readTextFile(resolveInsideVault(root, rel))
        if (!content.trim()) continue
        const clipped = content.slice(0, budget)
        noteParts.push(`【${rel}】\n${clipped}`)
        budget -= clipped.length
      } catch {
        // 单篇读取失败则跳过
      }
    }
  }

  const sourceBlock = noteParts.length > 0 ? `\n\n参考笔记（可作为内容依据）：\n${noteParts.join('\n\n')}` : ''
  const userContent = `演示主题：${topic}\n期望页数：${slideCount} 页（含封面）${sourceBlock}`

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: PPT_SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ],
      stream: false,
      temperature: 0.5,
      max_tokens: 6000,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(PPT_TIMEOUT_MS)
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const apiMessage = extractApiError(text)
    throw new Error(`DeepSeek 请求失败（${response.status}）：${apiMessage || text.slice(0, 200)}`)
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: unknown
  }
  const usage = recordRawUsage('ppt-outline', config.model, payload.usage) as AiUsage | null
  const outline = parsePptOutline(payload.choices?.[0]?.message?.content ?? '')
  return { ...outline, ...(usage ? { usage } : {}) }
}
