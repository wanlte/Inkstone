/** A5：DeepSeek 结构化摘要，长文本分段（并发 1），复用既有 json_object 范式 */
import { chunkText, parseAiSummary } from '../../shared/doc-summary'
import type { DocSummaryResult } from '../../shared/types'
import { extractApiError, type AiChatConfig } from './ai-service'
import { recordRawUsage } from './usage-service'

const SYSTEM_PROMPT = `你是「本地知识库」的文档摘要助手。只使用提供的文本，不要编造事实；用简体中文。
只输出一个 JSON 对象，不要输出其他文字或 Markdown 代码块。
JSON 结构：
{"conclusion":"核心结论（一两句）","points":["关键要点"],"terms":[{"term":"术语","meaning":"含义"}],"questions":["待解决问题"]}`

export async function summarizeDocument(
  config: AiChatConfig,
  text: string,
  chunkSize = 12000
): Promise<DocSummaryResult> {
  const chunks = chunkText(text.trim(), chunkSize)
  if (chunks.length === 0) throw new Error('文档没有可摘要的正文')
  const merged: DocSummaryResult = {
    conclusion: '', points: [], terms: [], questions: [], calls: chunks.length
  }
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
    const usage = recordRawUsage('doc-summary', config.model, payload.usage)
    if (usage) merged.usage = usage
    const parsed = parseAiSummary(payload.choices?.[0]?.message?.content ?? '')
    if (!merged.conclusion) merged.conclusion = parsed.conclusion
    merged.points.push(...parsed.points)
    merged.terms.push(...parsed.terms)
    merged.questions.push(...parsed.questions)
  }
  return merged
}
