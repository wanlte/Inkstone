import type { AiFeynmanRequest, AiFeynmanResult } from '../../shared/types'
import { readTextFile, resolveInsideVault } from '../lib/fs-utils'
import type { AiChatConfig } from './ai-service'
import { callJson, sliceJson } from './quiz-service'
import { vaultService } from './vault-service'

const MAX_NOTE_CHARS = 12000

const FEYNMAN_SYSTEM_PROMPT = `你是「本地知识库」应用里的学习教练。学生正在用费曼法复述一篇笔记，请对照原笔记判断他的复述。

要求：
1. 只依据给出的笔记，不编造事实。
2. gaps 列出学生遗漏或讲错的关键点（0-5 条），没有就返回空数组。
3. feedback 用一两句话总评，先肯定讲对的部分。
4. appendix 是一段可直接追加到笔记末尾的 Markdown，必须以「## 复述补充」开头，只补遗漏与讲错之处，不重复原文。
5. 全部使用简体中文。
6. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"gaps":["遗漏点"],"feedback":"总评","appendix":"## 复述补充\\n..."}`

export function parseFeynmanResult(raw: string): AiFeynmanResult {
  const jsonText = sliceJson(raw)
  if (!jsonText) throw new Error('AI 返回的复述点评无法解析，请重试')

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('AI 返回的复述点评无法解析，请重试')
  }

  const record = parsed as Record<string, unknown>
  const gaps = Array.isArray(record.gaps)
    ? record.gaps
        .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        .map((item) => item.trim())
    : []
  const feedback =
    typeof record.feedback === 'string' && record.feedback.trim()
      ? record.feedback.trim()
      : '（AI 未给出总评）'
  const appendix = typeof record.appendix === 'string' ? record.appendix.trim() : ''
  if (!appendix) throw new Error('AI 返回的补充内容为空，请重试')

  return { gaps, feedback, appendix }
}

export async function feynmanReview(
  config: AiChatConfig,
  request: AiFeynmanRequest
): Promise<AiFeynmanResult> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  const content = await readTextFile(resolveInsideVault(root, request.rel))
  const raw = await callJson(
    config,
    FEYNMAN_SYSTEM_PROMPT,
    `笔记路径：${request.rel}\n学习节点：${request.nodeTitle || '（未命名）'}\n\n原笔记：\n${content.slice(
      0,
      MAX_NOTE_CHARS
    )}\n\n我的复述：\n${request.answer}`,
    1500,
    'feynman'
  )
  return parseFeynmanResult(raw)
}
