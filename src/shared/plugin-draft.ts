import { buildPluginMarkdown, parsePluginMarkdown } from './plugin-markdown'
import type { PluginDraftRequest } from './types'

function splitList(value: string): string[] {
  return value
    .split(/[,，、;；]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function asList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function parsePluginDraft(raw: string, request: PluginDraftRequest): string {
  const text = typeof raw === 'string' ? raw.trim() : ''
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('插件起草结果无法解析，请重试')

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('插件起草结果不是合法 JSON，请重试')
  }

  const record = parsed as Record<string, unknown>
  const systemPrompt = asText(record.systemPrompt)
  if (!systemPrompt) throw new Error('插件起草缺少系统提示词，请重试')

  const triggers = asList(record.triggers)
  const inputFields = asList(record.inputFields)
  const markdown = buildPluginMarkdown(
    {
      name: request.name.trim(),
      intro: asText(record.intro) || request.scene.trim(),
      version: asText(record.version) || '0.1.0',
      triggers: triggers.length > 0 ? triggers : splitList(request.triggers),
      inputFields: inputFields.length > 0 ? inputFields : splitList(request.inputFields),
      depends: []
    },
    systemPrompt,
    asText(record.outputTemplate)
  )

  const check = parsePluginMarkdown(markdown, request.name.trim())
  if (check.errors.length > 0) {
    throw new Error(`插件定义不完整：${check.errors.join('；')}`)
  }
  return markdown
}
