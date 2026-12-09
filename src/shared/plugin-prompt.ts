import type { AiChatMessage } from './types'

export interface PluginPromptInput {
  name: string
  systemPrompt: string
  outputTemplate: string
}

export function buildPluginPromptLayer(plugin: PluginPromptInput): string {
  const parts = [`当前启用插件：「${plugin.name}」。以下插件要求优先于通用要求。`]
  const prompt = plugin.systemPrompt.trim()
  if (prompt) parts.push(`插件要求：\n${prompt}`)
  const template = plugin.outputTemplate.trim()
  if (template) parts.push(`输出模板：\n${template}`)
  return parts.join('\n\n')
}

export function composeChatSystemPrompt(base: string, pluginLayer?: string): string {
  const layer = pluginLayer?.trim()
  return layer ? `${layer}\n\n${base}` : base
}

/** 触发词前缀剥离后用于检索；问题为空时保留原文 */
export function replaceLatestUserQuestion(
  messages: AiChatMessage[],
  question: string
): AiChatMessage[] {
  const next = messages.map((message) => ({ ...message }))
  const trimmed = question.trim()
  if (!trimmed) return next
  for (let index = next.length - 1; index >= 0; index -= 1) {
    if (next[index].role === 'user') {
      next[index].content = trimmed
      break
    }
  }
  return next
}
