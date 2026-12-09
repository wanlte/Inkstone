import path from 'node:path'
import type {
  AiChatMessage,
  AiChatRequest,
  AiCitationSummary,
  AiCoachNode,
  AiLinkSuggestion,
  AiLinkSuggestResult,
  AiNoteDraft,
  AiSynthesizeRequest,
  AiSynthesisResult,
  AiUsage,
  LearningNode,
  LearningPath,
  LearningStage
} from '../../shared/types'
import { extractLinks, normalizeTarget } from '../../shared/wikilink'
import { isManagedFile } from '../../shared/app-files'
import { formatContextNotes, trimHistory } from '../../shared/ai-context'
import { composeChatSystemPrompt } from '../../shared/plugin-prompt'
import { computeUsage } from '../../shared/ai-usage'
import { summarizeCitations } from '../../shared/citations'
import {
  MAX_SYNTHESIS_CHARS,
  MAX_SYNTHESIS_NOTES,
  annotateSynthesis
} from '../../shared/synthesis'
import { listMarkdownFiles, readTextFile, resolveInsideVault } from '../lib/fs-utils'
import { linkIndex } from './link-index'
import { collectChatContext, readProgressDigest } from './context-service'
import { recordAiUsage, recordRawUsage } from './usage-service'
import { vaultService } from './vault-service'

export const AI_MODEL = 'deepseek-flash'
export const AI_DEFAULT_BASE_URL = 'https://api.deepseek.com'

const MAX_CONTEXT_CHARS = 30000
const MAX_FILE_CHARS = 3000
const PATH_TIMEOUT_MS = 180000
const MAX_LINK_NOTE_CHARS = 12000
const MAX_LINK_CANDIDATE_CHARS = 15000
const MAX_LINK_RELATED = 6
const MAX_PINNED_SOURCES = 5
const SYNTHESIS_PER_NOTE_CHARS = 4000

export interface AiChatConfig {
  apiKey: string
  baseUrl: string
  model: string
}

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const PATH_SYSTEM_PROMPT = `你是「本地知识库」应用里的学习教练。用户把一个项目文件夹作为教材，你要基于这些笔记生成一条由浅入深的学习路径，帮助用户逐步掌握这个项目。

要求：
1. 只使用提供的笔记内容，不要编造笔记里没有的事实。
2. 路径分 3-6 个阶段；每个阶段 2-5 个学习节点；节点按理解依赖排序（先基础后深入）。
3. 每个节点必须关联到一篇真实存在的笔记路径（从给出的笔记列表中选择最相关的一篇）。
4. checkQuestion 是检验用户是否真正理解的开放性问题，不要出选择题。
5. 全部内容使用简体中文。
6. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"title":"项目名","summary":"两句话以内概述","stages":[{"name":"阶段名","goal":"本阶段目标","nodes":[{"id":"s1n1","title":"节点标题","notePath":"笔记路径","why":"为什么现在学它（一两句）","checkQuestion":"检验问题"}]}]}`

function buildQaSystemPrompt(notesText: string, pinnedSources: string[]): string {
  const pinnedLine =
    pinnedSources.length > 0
      ? `\n用户固定的参考笔记（必须优先依据）：${pinnedSources.join('、')}`
      : ''

  return `你是「本地知识库」应用里的问答助手，根据下面提供的本地笔记内容，直接回答用户的问题。${pinnedLine}

规则：
- 先给结论，再给必要的解释；用简体中文，条理清晰，可以用列表或表格。
- 回答中的关键结论尽量在句末用 [[笔记路径]] 标注来源，路径必须来自下面的笔记，不要编造。
- 如果笔记里没有相关内容，直接说明「笔记中没有相关记录」，然后可以把回答标为「补充」，用通用知识作答，不要编造笔记里的事实。
- 不要反问用户，除非问题本身缺少关键信息无法回答。

笔记内容（按相关性挑选，可能被截断）：
${notesText}`
}

function buildChatSystemPrompt(
  node: AiCoachNode | null,
  notesText: string,
  progressDigest = '',
  pinnedSources: string[] = [],
  mode: 'coach' | 'qa' = 'coach'
): string {
  if (mode === 'qa') return buildQaSystemPrompt(notesText, pinnedSources)

  const nodeLine = node
    ? `当前学习节点：${node.title}${node.notePath ? `（笔记：${node.notePath}）` : ''}${
        node.checkQuestion ? `\n检验问题：${node.checkQuestion}` : ''
      }`
    : '当前还没有选择具体学习节点，用户可能在自由提问。'
  const progressLine = progressDigest ? `\n学习进度：${progressDigest}` : ''
  const pinnedLine =
    pinnedSources.length > 0
      ? `\n用户固定的参考笔记（必须优先依据，并优先引用）：${pinnedSources.join('、')}`
      : ''

  return `你是「本地知识库」应用里的学习教练，正在带用户学习一个项目。
${nodeLine}${progressLine}${pinnedLine}

以下教材按与当前问题的相关性挑选（可能被截断，也可能包含学习范围外的相关笔记）。回答时优先依据这些笔记，引用时注明笔记路径；如果笔记里没有相关内容，明确说明并给出通用建议，不要编造项目事实。

规则：
- 用简体中文，简洁、分层，必要时用列表。
- 回答中的关键结论尽量在句末用 [[笔记路径]] 标注来源，路径必须来自教材，不要编造。
- 先回答问题或讲解概念，再用一两句话追问或检验用户的理解。
- 当用户回答后，先指出答对/遗漏的关键点，再补充一点更深入的新知识。
- 如果用户的理解缺口暴露出笔记缺失或表述不清，指出应该补写或修改哪篇笔记。

教材：
${notesText}`
}

export async function collectScopeNotes(
  scopeRel: string
): Promise<Array<{ rel: string; content: string }>> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  const files = await listMarkdownFiles(root, scopeRel)
  const notes: Array<{ rel: string; content: string }> = []
  let budget = MAX_CONTEXT_CHARS

  for (const rel of files) {
    if (budget <= 0) break
    if (isManagedFile(rel)) continue
    let content: string
    try {
      content = await readTextFile(path.join(root, rel))
    } catch {
      continue
    }
    const clipped = content.slice(0, Math.min(MAX_FILE_CHARS, budget))
    budget -= clipped.length
    notes.push({
      rel,
      content: clipped.length < content.length ? `${clipped}\n…（已截断）` : clipped
    })
  }

  return notes
}

export function extractApiError(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } }
    return parsed.error?.message ?? ''
  } catch {
    return ''
  }
}

export async function streamChat(
  config: AiChatConfig,
  messages: OpenAiMessage[],
  onDelta: (delta: string) => void,
  signal?: AbortSignal
): Promise<AiUsage | null> {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      stream: true,
      temperature: 0.6,
      stream_options: { include_usage: true }
    }),
    signal
  })

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '')
    const apiMessage = extractApiError(text)
    throw new Error(`DeepSeek 请求失败（${response.status}）：${apiMessage || text.slice(0, 200)}`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let usage: AiUsage | null = null

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    let newlineIndex = buffer.indexOf('\n')
    while (newlineIndex >= 0) {
      const line = buffer.slice(0, newlineIndex).trim()
      buffer = buffer.slice(newlineIndex + 1)
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim()
        if (data === '[DONE]') return usage
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string } }>
            usage?: unknown
          }
          const delta = parsed.choices?.[0]?.delta?.content
          if (delta) onDelta(delta)
          if (parsed.usage) usage = computeUsage(config.model, parsed.usage, new Date()) ?? usage
        } catch {
          // 忽略无法解析的保活行
        }
      }
      newlineIndex = buffer.indexOf('\n')
    }
  }
  return usage
}

export function parseLearningPath(raw: string): LearningPath {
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
  const stagesRaw = Array.isArray(record.stages) ? record.stages : []
  const stages: LearningStage[] = []

  for (const [stageIndex, stageRaw] of stagesRaw.entries()) {
    if (typeof stageRaw !== 'object' || stageRaw === null) continue
    const stageRecord = stageRaw as Record<string, unknown>
    const nodesRaw = Array.isArray(stageRecord.nodes) ? stageRecord.nodes : []
    const nodes: LearningNode[] = []

    for (const [nodeIndex, nodeRaw] of nodesRaw.entries()) {
      if (typeof nodeRaw !== 'object' || nodeRaw === null) continue
      const nodeRecord = nodeRaw as Record<string, unknown>
      const title = typeof nodeRecord.title === 'string' ? nodeRecord.title.trim() : ''
      if (!title) continue
      nodes.push({
        id:
          typeof nodeRecord.id === 'string' && nodeRecord.id.trim()
            ? nodeRecord.id.trim()
            : `s${stageIndex + 1}n${nodeIndex + 1}`,
        title,
        notePath: typeof nodeRecord.notePath === 'string' ? nodeRecord.notePath.trim() : '',
        why: typeof nodeRecord.why === 'string' ? nodeRecord.why.trim() : '',
        checkQuestion:
          typeof nodeRecord.checkQuestion === 'string' && nodeRecord.checkQuestion.trim()
            ? nodeRecord.checkQuestion.trim()
            : undefined
      })
    }

    if (nodes.length === 0) continue
    stages.push({
      name: typeof stageRecord.name === 'string' ? stageRecord.name.trim() : `阶段 ${stageIndex + 1}`,
      goal: typeof stageRecord.goal === 'string' ? stageRecord.goal.trim() : '',
      nodes
    })
  }

  if (stages.length === 0) throw new Error('AI 没有返回有效的学习阶段，请重试')

  return {
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : '学习路径',
    summary: typeof record.summary === 'string' ? record.summary.trim() : '',
    stages
  }
}

export async function generateLearningPath(
  config: AiChatConfig,
  scopeRel: string
): Promise<LearningPath> {
  const notes = await collectScopeNotes(scopeRel)
  if (notes.length === 0) throw new Error('该文件夹下没有 .md 笔记，无法生成学习路径')

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: PATH_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `教材文件夹：${scopeRel || '（知识库根目录）'}\n\n${formatContextNotes(notes)}`
        }
      ] satisfies OpenAiMessage[],
      stream: false,
      temperature: 0.3,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(PATH_TIMEOUT_MS)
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
  recordRawUsage('path', config.model, payload.usage)
  const content = payload.choices?.[0]?.message?.content ?? ''
  const learningPath = parseLearningPath(content)

  // 把 AI 编造的笔记路径修正为空，避免点击时打开不存在的文件
  const validPaths = new Set(notes.map((note) => note.rel))
  for (const stage of learningPath.stages) {
    for (const node of stage.nodes) {
      if (node.notePath && !validPaths.has(node.notePath)) node.notePath = ''
    }
  }

  return learningPath
}

const SYNTHESIS_SYSTEM_PROMPT = `你是「本地知识库」应用里的综述编辑，负责把用户选中的几篇 Markdown 笔记整理成一篇新的笔记。

要求：
1. 只使用提供的笔记内容，不要编造笔记里没有的事实；笔记没有覆盖的地方可以提出待补充问题，但要说明这是补充。
2. 用简体中文输出完整 Markdown 全文，第一行是一级标题。
3. 除了标题、代码块和表格，每一个正文段落末尾都必须用 [[笔记路径]] 标注来源；路径必须从「可用来源」列表中原样选择。
4. 如果某个段落是你基于通用知识补充的、没有笔记依据，必须在段末标注（未引用）。
5. 「综述」按主题组织，给出整体脉络、关键点与待补问题；「面试卡」按问题清单组织，每题给参考答案要点和可能的追问。
6. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"title":"笔记标题","content":"完整 Markdown 正文"}`

interface SynthesisDraft {
  title: string
  content: string
}

export function parseSynthesis(raw: string): SynthesisDraft {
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
  const content = typeof record.content === 'string' ? record.content.trim() : ''
  if (!content) throw new Error('AI 没有返回有效的综述内容，请重试')

  return {
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : 'AI 综述',
    content
  }
}

export async function synthesizeNotes(
  config: AiChatConfig,
  request: AiSynthesizeRequest
): Promise<AiSynthesisResult> {
  const paths = [
    ...new Set(
      request.paths
        .filter((rel) => typeof rel === 'string')
        .map((rel) => rel.trim())
        .filter(Boolean)
    )
  ]
  if (paths.length === 0) throw new Error('请先选择要综述的笔记')
  if (paths.length > MAX_SYNTHESIS_NOTES) {
    throw new Error(`一次最多选择 ${MAX_SYNTHESIS_NOTES} 篇笔记`)
  }

  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')

  const perNote = Math.min(
    SYNTHESIS_PER_NOTE_CHARS,
    Math.floor(MAX_SYNTHESIS_CHARS / paths.length)
  )
  const notes: Array<{ rel: string; content: string }> = []
  let budget = MAX_SYNTHESIS_CHARS

  for (const rel of paths) {
    if (budget <= 0) break
    if (isManagedFile(rel)) continue
    let content: string
    try {
      content = await readTextFile(resolveInsideVault(root, rel))
    } catch {
      continue
    }
    const cap = Math.min(perNote, budget)
    const clipped = content.slice(0, cap)
    if (!clipped.trim()) continue
    budget -= clipped.length
    notes.push({
      rel,
      content: clipped.length < content.length ? `${clipped}\n…（已截断）` : clipped
    })
  }

  if (notes.length === 0) throw new Error('选中的笔记无法读取，请重新选择')

  const kindLabel = request.kind === 'interview' ? '面试卡' : '综述'
  const query = typeof request.query === 'string' ? request.query.trim().slice(0, 200) : ''
  const sourceList = notes.map((note) => `- ${note.rel}`).join('\n')
  const userContent = `任务：生成${kindLabel}
搜索词：${query || '（无）'}

可用来源（引用时路径必须与列表完全一致）：
${sourceList}

教材：
${formatContextNotes(notes)}`

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: SYNTHESIS_SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ] satisfies OpenAiMessage[],
      stream: false,
      temperature: 0.3,
      max_tokens: 8000,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(PATH_TIMEOUT_MS)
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
  const usage = recordRawUsage('synthesis', config.model, payload.usage)
  const draft = parseSynthesis(payload.choices?.[0]?.message?.content ?? '')
  const annotation = annotateSynthesis(
    draft.content,
    notes.map((note) => note.rel)
  )

  return {
    title: draft.title,
    content: annotation.content,
    citedSources: annotation.citedSources,
    uncitedParagraphs: annotation.uncitedParagraphs,
    noteCount: notes.length,
    ...(usage ? { usage } : {})
  }
}

const DRAFT_SYSTEM_PROMPT = `你是「本地知识库」应用里的学习教练，负责改进用户的 Markdown 笔记。

要求：
1. 输出整篇重写后的完整 Markdown 新笔记，不是片段、diff 或说明。
2. 保留原笔记的结构、事实与所有 [[wikilink]] 链接；补全和修正必须在原笔记事实之上，不要编造原笔记里没有的项目事实。
3. 可以补充解释、示例、检查问题，修正错误与表述不清处；使用简体中文。
4. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"summary":"本次改动的简短说明（一两句）","content":"完整的新笔记 Markdown"}`

export function parseNoteDraft(raw: string): AiNoteDraft {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('AI 返回内容无效，请重试')

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('AI 返回的 JSON 解析失败，请重试')
  }

  const record = parsed as Record<string, unknown>
  const content = typeof record.content === 'string' ? record.content.trim() : ''
  if (!content) throw new Error('AI 返回内容无效，请重试')

  return {
    summary: typeof record.summary === 'string' ? record.summary.trim() : '',
    content
  }
}

export async function draftNoteImprovement(
  config: AiChatConfig,
  rel: string,
  noteContent: string
): Promise<AiNoteDraft> {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: DRAFT_SYSTEM_PROMPT },
        { role: 'user', content: `笔记路径：${rel}\n\n原笔记：\n${noteContent}` }
      ] satisfies OpenAiMessage[],
      stream: false,
      temperature: 0.3,
      max_tokens: 8000,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(PATH_TIMEOUT_MS)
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
  recordRawUsage('draft', config.model, payload.usage)
  return parseNoteDraft(payload.choices?.[0]?.message?.content ?? '')
}

const LINK_SUGGEST_PROMPT = `你是「本地知识库」应用里的链接助手，负责帮用户把孤立的笔记用 [[wikilink]] 连接起来。

你会收到：一篇当前笔记的路径与正文，当前笔记已经链接过的目标，以及知识库里的候选笔记列表（路径、标题、开头摘要）。

要求：
1. 只从候选笔记列表中选择，notePath 必须与列表中的路径完全一致，不要编造不存在的路径。
2. 不要推荐已经在「已链接目标」里的笔记。
3. 选 3-5 篇与当前笔记主题最相关的；相关性不足时可以少于 3 篇，宁缺毋滥。
4. reason 用一句简体中文说明两篇笔记为什么相关、链接它对学习有什么帮助。
5. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"related":[{"notePath":"候选笔记的路径","reason":"相关性说明"}]}`

function baseName(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

export function parseLinkSuggestions(
  raw: string,
  validPaths: Set<string>,
  selfRel: string
): AiLinkSuggestion[] {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    return []
  }

  const record = parsed as Record<string, unknown>
  const relatedRaw = Array.isArray(record.related) ? record.related : []
  const seen = new Set<string>()
  const related: AiLinkSuggestion[] = []

  for (const item of relatedRaw) {
    if (related.length >= MAX_LINK_RELATED) break
    if (typeof item !== 'object' || item === null) continue
    const itemRecord = item as Record<string, unknown>
    const path = typeof itemRecord.notePath === 'string' ? itemRecord.notePath.trim() : ''
    if (!path || path === selfRel || !validPaths.has(path) || seen.has(path)) continue
    seen.add(path)
    related.push({
      path,
      title: baseName(path),
      reason: typeof itemRecord.reason === 'string' ? itemRecord.reason.trim() : ''
    })
  }

  return related
}

interface LinkCandidate {
  rel: string
  title: string
  excerpt: string
}

async function collectLinkCandidates(selfRel: string): Promise<LinkCandidate[]> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')

  const candidates: LinkCandidate[] = []
  let budget = MAX_LINK_CANDIDATE_CHARS

  for (const entry of linkIndex.titles()) {
    if (budget <= 0) break
    if (entry.path === selfRel || isManagedFile(entry.path)) continue
    let content: string
    try {
      content = await readTextFile(path.join(root, entry.path))
    } catch {
      continue
    }
    const excerpt = content.replace(/\s+/g, ' ').trim().slice(0, 80)
    budget -= excerpt.length + entry.path.length + entry.name.length
    candidates.push({ rel: entry.path, title: entry.name, excerpt })
  }

  return candidates
}

export async function suggestLinks(
  config: AiChatConfig,
  rel: string,
  content: string
): Promise<AiLinkSuggestResult> {
  const candidates = await collectLinkCandidates(rel)
  if (candidates.length === 0) throw new Error('知识库里还没有其他笔记，无法推荐相关笔记')

  const linkedTargets = [
    ...new Set(extractLinks(content).map((link) => normalizeTarget(link.target)))
  ].filter((target) => target && target !== normalizeTarget(rel))

  const candidateText = candidates
    .map((candidate) => `- ${candidate.rel}｜${candidate.title}｜${candidate.excerpt}`)
    .join('\n')

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: LINK_SUGGEST_PROMPT },
        {
          role: 'user',
          content: `当前笔记：${rel}\n\n当前笔记正文（可能截断）：\n${content.slice(
            0,
            MAX_LINK_NOTE_CHARS
          )}\n\n已链接目标：${linkedTargets.length > 0 ? linkedTargets.join('、') : '（无）'}\n\n候选笔记列表：\n${candidateText}`
        }
      ] satisfies OpenAiMessage[],
      stream: false,
      temperature: 0.3,
      max_tokens: 1200,
      response_format: { type: 'json_object' },
      signal: AbortSignal.timeout(PATH_TIMEOUT_MS)
    })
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
  recordRawUsage('link-suggest', config.model, payload.usage)
  const related = parseLinkSuggestions(
    payload.choices?.[0]?.message?.content ?? '',
    new Set(candidates.map((candidate) => candidate.rel)),
    rel
  )
  return { related }
}

const controllers = new Map<string, AbortController>()

export function abortChat(requestId: string): void {
  controllers.get(requestId)?.abort()
  controllers.delete(requestId)
}

export interface ChatCoachCallbacks {
  onChunk: (delta: string) => void
  onDone: (
    aborted: boolean,
    sources?: string[],
    citations?: AiCitationSummary,
    usage?: AiUsage
  ) => void
}

export interface ChatCoachOptions {
  pluginLayer?: string
}

export async function chatWithCoach(
  config: AiChatConfig,
  request: AiChatRequest,
  callbacks: ChatCoachCallbacks,
  options: ChatCoachOptions = {}
): Promise<void> {
  const pinnedSources = [
    ...new Set(
      (request.pinnedSources ?? [])
        .filter((rel) => typeof rel === 'string')
        .map((rel) => rel.trim())
        .filter(Boolean)
    )
  ].slice(0, MAX_PINNED_SOURCES)
  const latestUser =
    [...request.messages].reverse().find((message) => message.role === 'user')?.content ?? ''
  const notes = await collectChatContext(
    request.scopeDir,
    request.node,
    latestUser,
    pinnedSources
  )
  const sourcePaths = notes.map((note) => note.rel)
  const mode = request.mode ?? 'coach'
  const progressDigest = mode === 'qa' ? '' : await readProgressDigest()
  const system = composeChatSystemPrompt(
    buildChatSystemPrompt(request.node, formatContextNotes(notes), progressDigest, pinnedSources, mode),
    options.pluginLayer
  )
  const messages: OpenAiMessage[] = [
    { role: 'system', content: system },
    ...trimHistory(request.messages).map((message: AiChatMessage) => ({
      role: message.role,
      content: message.content
    }))
  ]

  const controller = new AbortController()
  controllers.set(request.requestId, controller)
  let answer = ''

  try {
    const streamed = await streamChat(
      config,
      messages,
      (delta) => {
        answer += delta
        callbacks.onChunk(delta)
      },
      controller.signal
    )
    const usage = streamed ? recordAiUsage('chat', config.model, streamed) : undefined
    const citations =
      pinnedSources.length > 0 ? summarizeCitations(answer, pinnedSources).summary : undefined
    callbacks.onDone(false, sourcePaths, citations, usage)
  } catch (err) {
    if (controller.signal.aborted) {
      const citations =
        pinnedSources.length > 0 ? summarizeCitations(answer, pinnedSources).summary : undefined
      callbacks.onDone(true, sourcePaths, citations)
      return
    }
    throw err
  } finally {
    controllers.delete(request.requestId)
  }
}
