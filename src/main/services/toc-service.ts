/** DeepSeek 语义目录：参照 doc-summary-service.ts 的 json_object + 分段（并发 1）范式 */
import { chunkText } from '../../shared/doc-summary'
import { parseAiTocItems } from '../../shared/toc-ai'
import type { AiTocItem } from '../../shared/toc-model'
import { extractApiError, type AiChatConfig } from './ai-service'
import { recordRawUsage } from './usage-service'

const SYSTEM_PROMPT = `你是「本地知识库」的目录助手。只使用提供的文本，不要编造事实；用简体中文。
为文本提炼一份语义大纲，只输出一个 JSON 对象，不要输出其他文字或 Markdown 代码块。
JSON 结构：
{"items":[{"title":"语义化标题","level":1,"sourceTitle":"原文中对应的标题原文"}]}
要求：sourceTitle 必须逐字引用原文中出现的标题；level 取 1-6；items 不超过 40 项。`

export async function generateToc(
  config: AiChatConfig,
  text: string,
  chunkSize = 12000
): Promise<{ items: AiTocItem[]; calls: number }> {
  const chunks = chunkText(text.trim(), chunkSize)
  if (chunks.length === 0) throw new Error('文档没有可生成目录的正文')
  const items: AiTocItem[] = []
  for (const chunk of chunks) {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: chunk }
        ],
        stream: false,
        temperature: 0.3,
        max_tokens: 2000,
        response_format: { type: 'json_object' }
      }),
      signal: AbortSignal.timeout(180000)
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`DeepSeek 请求失败（${response.status}）：${extractApiError(body) || body.slice(0, 200)}`)
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
      usage?: unknown
    }
    recordRawUsage('toc', config.model, payload.usage)
    items.push(...parseAiTocItems(payload.choices?.[0]?.message?.content ?? ''))
  }
  return { items, calls: chunks.length }
}
