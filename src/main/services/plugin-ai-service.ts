import type {
  AiChatRequest,
  AiUsage,
  PluginDraftRequest,
  PluginDraftResult,
  PluginTestRequest,
  PluginTestResult
} from '../../shared/types'
import { parsePluginDraft } from '../../shared/plugin-draft'
import { buildPluginPromptLayer } from '../../shared/plugin-prompt'
import { chatWithCoach, type AiChatConfig } from './ai-service'
import { pluginService } from './plugin-service'
import { callJson } from './quiz-service'
import { vaultService } from './vault-service'

const DRAFT_SYSTEM_PROMPT = `你是「本地知识库」应用的插件起草助手。根据用户给出的五项信息，起草一个单文件插件定义。

要求：
1. 系统提示词用简体中文，说明插件任务、只依据提供的本地笔记作答、不编造、引用时用 [[笔记路径]] 标注来源。
2. 输出模板给出 Markdown 小节骨架，贴合期望输出。
3. 触发词保持简短、互不重复。
4. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"intro":"一句话介绍","version":"0.1.0","triggers":["触发词"],"inputFields":["输入字段"],"systemPrompt":"系统提示词","outputTemplate":"输出模板"}`

export async function draftPlugin(
  config: AiChatConfig,
  request: PluginDraftRequest
): Promise<PluginDraftResult> {
  const raw = await callJson(
    config,
    DRAFT_SYSTEM_PROMPT,
    `插件名称：${request.name}\n面向场景：${request.scene}\n输入字段：${request.inputFields}\n期望输出：${request.expectedOutput}\n触发词：${request.triggers}`,
    1800,
    'draft'
  )
  return { markdown: parsePluginDraft(raw, request) }
}

export async function testRunPlugin(
  config: AiChatConfig,
  request: PluginTestRequest
): Promise<PluginTestResult> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  const input = request.input.trim()
  if (!input) throw new Error('请输入试运行内容')

  const prompt = await pluginService.getPrompt(root, request.slug)
  const layer = buildPluginPromptLayer({
    name: prompt.meta.name,
    systemPrompt: prompt.systemPrompt,
    outputTemplate: prompt.outputTemplate
  })

  const chatRequest: AiChatRequest = {
    requestId: `plugin-test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    scopeDir: '',
    node: null,
    messages: [{ role: 'user', content: input }],
    mode: 'qa'
  }

  let reply = ''
  let sources: string[] = []
  let usage: AiUsage | undefined

  await chatWithCoach(
    config,
    chatRequest,
    {
      onChunk: (delta) => {
        reply += delta
      },
      onDone: (_aborted, doneSources, _citations, doneUsage) => {
        sources = doneSources ?? []
        usage = doneUsage
      }
    },
    { pluginLayer: layer }
  )

  return { reply: reply.trim(), sources, ...(usage ? { usage } : {}) }
}
