import { ipcMain, shell } from 'electron'
import { IPC } from '../../shared/ipc'
import type {
  AiChatRequest,
  AiChunkEvent,
  AiConfigInfo,
  AiDoneEvent,
  AiDraftRequest,
  AiErrorEvent,
  AiFeynmanRequest,
  AiFeynmanResult,
  AiFileOpsApplyRequest,
  AiFileOpsApplyResult,
  AiFileOpsPlanRequest,
  AiFileOpsPlanResult,
  AiFileOpsUndoResult,
  AiFolderLinkApplyRequest,
  AiFolderLinkApplyResult,
  AiFolderLinkPreview,
  AiFolderLinkUndoInfo,
  AiFolderLinkUndoResult,
  AiGradeRequest,
  AiLinkSuggestRequest,
  AiLinkSuggestResult,
  AiNoteDraft,
  AiPptOutline,
  AiPptRequest,
  AiQuizRequest,
  AiStatus,
  AiSynthesizeRequest,
  AiSynthesisResult,
  AiUsageReport,
  DocSummaryRequest,
  DocSummaryResult,
  TocGenerateRequest,
  TocGenerateResult,
  LearningPath,
  QuizGrade,
  QuizQuestion
} from '../../shared/types'
import {
  ensureConfigFile,
  envFilePaths,
  loadConfig,
  resolveApiKey,
  resolveBaseUrl,
  saveConfig
} from '../lib/config'
import { readTextFile, resolveInsideVault } from '../lib/fs-utils'
import {
  AI_DEFAULT_BASE_URL,
  AI_MODEL,
  abortChat,
  chatWithCoach,
  draftNoteImprovement,
  generateLearningPath,
  suggestLinks,
  synthesizeNotes,
  type AiChatConfig
} from '../services/ai-service'
import { generateQuiz, gradeQuiz } from '../services/quiz-service'
import { feynmanReview } from '../services/feynman-service'
import {
  applyFolderLinks,
  folderLinkUndoInfo,
  previewFolderLinks,
  undoFolderLinks
} from '../services/folder-link-service'
import {
  applyFileOps,
  planFileOps,
  undoFileOps
} from '../services/file-ops-ai-service'
import { generatePptOutline } from '../services/ppt-service'
import { summarizeDocument } from '../services/doc-summary-service'
import { generateToc } from '../services/toc-service'
import { getUsageReport } from '../services/usage-service'
import { vaultService } from '../services/vault-service'
import { appendEvent } from '../services/event-service'
import { pluginService } from '../services/plugin-service'
import { buildPluginPromptLayer, replaceLatestUserQuestion } from '../../shared/plugin-prompt'

const MAX_DRAFT_NOTE_CHARS = 12000
const MAX_LINK_NOTE_CHARS = 12000

function getAiStatus(): AiStatus {
  const { value, source } = resolveApiKey()
  return { hasKey: Boolean(value), model: AI_MODEL, keySource: source }
}

export function requireAiConfig(): AiChatConfig {
  const { value: key } = resolveApiKey()
  if (!key) {
    throw new Error(
      '未配置 DeepSeek API Key：可在「学习」面板填写，或编辑本地配置文件 config.json / .env'
    )
  }
  const { value: baseUrl } = resolveBaseUrl()
  return {
    apiKey: key,
    baseUrl: baseUrl ?? AI_DEFAULT_BASE_URL,
    model: AI_MODEL
  }
}

export function registerAiIpc(): void {
  ipcMain.handle(IPC.aiStatus, (): AiStatus => getAiStatus())

  ipcMain.handle(IPC.aiSetKey, (_event, key: string | null): AiStatus => {
    const config = loadConfig()
    const trimmed = typeof key === 'string' ? key.trim() : ''
    if (trimmed) config.deepseekApiKey = trimmed
    else delete config.deepseekApiKey
    saveConfig(config)
    return getAiStatus()
  })

  ipcMain.handle(IPC.aiConfigInfo, (): AiConfigInfo => {
    const key = resolveApiKey()
    const baseUrl = resolveBaseUrl()
    return {
      configPath: ensureConfigFile(),
      envFiles: envFilePaths(),
      keySource: key.source,
      baseUrl: baseUrl.value ?? AI_DEFAULT_BASE_URL,
      baseUrlSource: baseUrl.source
    }
  })

  ipcMain.handle(IPC.aiOpenConfig, (): void => {
    shell.showItemInFolder(ensureConfigFile())
  })

  ipcMain.handle(IPC.aiGeneratePath, (_event, scopeDir: string): Promise<LearningPath> => {
    if (typeof scopeDir !== 'string') throw new Error('参数非法')
    return generateLearningPath(requireAiConfig(), scopeDir)
  })

  ipcMain.handle(
    IPC.aiDraftNote,
    async (_event, request: AiDraftRequest): Promise<AiNoteDraft> => {
      if (!request || typeof request.rel !== 'string' || !request.rel) {
        throw new Error('参数非法')
      }
      const root = vaultService.currentRoot
      if (!root) throw new Error('尚未打开知识库文件夹')
      const content = await readTextFile(resolveInsideVault(root, request.rel))
      if (content.length > MAX_DRAFT_NOTE_CHARS) {
        throw new Error(`笔记超过 ${MAX_DRAFT_NOTE_CHARS} 字符，无法整篇重写`)
      }
      return draftNoteImprovement(requireAiConfig(), request.rel, content)
    }
  )

  ipcMain.handle(
    IPC.aiSuggestLinks,
    async (_event, request: AiLinkSuggestRequest): Promise<AiLinkSuggestResult> => {
      if (
        !request ||
        typeof request.rel !== 'string' ||
        !request.rel ||
        typeof request.content !== 'string'
      ) {
        throw new Error('参数非法')
      }
      return suggestLinks(
        requireAiConfig(),
        request.rel,
        request.content.slice(0, MAX_LINK_NOTE_CHARS)
      )
    }
  )

  ipcMain.handle(IPC.aiChat, async (event, request: AiChatRequest): Promise<void> => {
    if (!request || typeof request.requestId !== 'string' || !Array.isArray(request.messages)) {
      throw new Error('参数非法')
    }
    const sender = event.sender
    const root = vaultService.currentRoot
    if (!root) throw new Error('尚未打开知识库文件夹')

    const latestUser =
      [...request.messages].reverse().find((message) => message.role === 'user')?.content ?? ''
    const resolved = await pluginService.resolveTrigger(root, latestUser, request.plugin ?? null)
    if (resolved.reason) {
      sender.send(IPC.evtAiError, {
        requestId: request.requestId,
        message: resolved.reason
      } satisfies AiErrorEvent)
      return
    }

    let pluginSlug: string | undefined
    let pluginLayer: string | undefined
    let effectiveRequest = request
    if (resolved.route) {
      pluginSlug = resolved.route.slug
      const prompt = await pluginService.getPrompt(root, resolved.route.slug)
      pluginLayer = buildPluginPromptLayer({
        name: prompt.meta.name,
        systemPrompt: prompt.systemPrompt,
        outputTemplate: prompt.outputTemplate
      })
      effectiveRequest = {
        ...request,
        messages: replaceLatestUserQuestion(request.messages, resolved.route.question)
      }
    }
    const question = resolved.route?.question || latestUser

    let answer = ''
    try {
      await chatWithCoach(
        requireAiConfig(),
        effectiveRequest,
        {
          onChunk: (delta) => {
            answer += delta
            sender.send(IPC.evtAiChunk, {
              requestId: request.requestId,
              delta
            } satisfies AiChunkEvent)
          },
          onDone: (aborted, sources, citations, usage) => {
            sender.send(IPC.evtAiDone, {
              requestId: request.requestId,
              aborted,
              ...(sources && sources.length > 0 ? { sources } : {}),
              ...(citations ? { citations } : {}),
              ...(usage ? { usage } : {})
            } satisfies AiDoneEvent)

            const at = new Date().toISOString()
            if (sources && sources.length > 0) {
              void appendEvent(root, {
                at,
                type: 'retrieve',
                input: question,
                output: `命中 ${sources.length} 篇笔记`,
                sources
              })
            }
            void appendEvent(root, {
              at,
              type: pluginSlug ? 'plugin' : 'chat',
              ...(pluginSlug ? { plugin: pluginSlug } : {}),
              input: question,
              output: answer,
              sources: sources ?? [],
              ...(usage ? { usage } : {})
            })
          }
        },
        { pluginLayer }
      )
    } catch (err) {
      sender.send(IPC.evtAiError, {
        requestId: request.requestId,
        message: err instanceof Error ? err.message : String(err)
      } satisfies AiErrorEvent)
    }
  })

  ipcMain.handle(
    IPC.aiGenerateQuiz,
    (_event, request: AiQuizRequest): Promise<QuizQuestion[]> => {
      if (!request || typeof request.scopeDir !== 'string' || !request.node) {
        throw new Error('参数非法')
      }
      return generateQuiz(requireAiConfig(), request)
    }
  )

  ipcMain.handle(IPC.aiGradeQuiz, (_event, request: AiGradeRequest): Promise<QuizGrade> => {
    if (
      !request ||
      typeof request.question !== 'string' ||
      !request.question.trim() ||
      typeof request.referenceAnswer !== 'string' ||
      typeof request.answer !== 'string'
    ) {
      throw new Error('参数非法')
    }
    return gradeQuiz(requireAiConfig(), request)
  })

  ipcMain.handle(
    IPC.aiFeynman,
    (_event, request: AiFeynmanRequest): Promise<AiFeynmanResult> => {
      if (
        !request ||
        typeof request.rel !== 'string' ||
        !request.rel ||
        typeof request.answer !== 'string' ||
        !request.answer.trim()
      ) {
        throw new Error('参数非法')
      }
      return feynmanReview(requireAiConfig(), request)
    }
  )

  ipcMain.handle(
    IPC.aiSynthesize,
    (_event, request: AiSynthesizeRequest): Promise<AiSynthesisResult> => {
      if (
        !request ||
        !Array.isArray(request.paths) ||
        request.paths.length === 0 ||
        request.paths.some((rel) => typeof rel !== 'string' || !rel.trim()) ||
        (request.kind !== 'summary' && request.kind !== 'interview')
      ) {
        throw new Error('参数非法')
      }
      return synthesizeNotes(requireAiConfig(), request)
    }
  )

  ipcMain.handle(
    IPC.aiSummarizeDoc,
    (_event, request: DocSummaryRequest): Promise<DocSummaryResult> => {
      if (!request || typeof request.text !== 'string' || !request.text.trim()) {
        throw new Error('参数非法：没有可摘要的正文')
      }
      return summarizeDocument(requireAiConfig(), request.text)
    }
  )

  ipcMain.handle(
    IPC.tocGenerate,
    (_event, request: TocGenerateRequest): Promise<TocGenerateResult> => {
      if (!request || typeof request.text !== 'string' || !request.text.trim()) {
        throw new Error('参数非法：没有可生成目录的正文')
      }
      return generateToc(requireAiConfig(), request.text)
    }
  )

  ipcMain.handle(
    IPC.aiGeneratePpt,
    (_event, request: AiPptRequest): Promise<AiPptOutline> => {
      if (!request || typeof request.topic !== 'string' || !request.topic.trim()) {
        throw new Error('演示主题不能为空')
      }
      return generatePptOutline(requireAiConfig(), request)
    }
  )

  ipcMain.handle(IPC.aiUsageReport, (): AiUsageReport => getUsageReport(AI_MODEL))

  ipcMain.handle(IPC.aiFolderLinksPreview, (_event, dir: string): Promise<AiFolderLinkPreview> => {
    if (typeof dir !== 'string') throw new Error('参数非法')
    return previewFolderLinks(requireAiConfig(), dir)
  })

  ipcMain.handle(
    IPC.aiFolderLinksApply,
    (_event, request: AiFolderLinkApplyRequest): Promise<AiFolderLinkApplyResult> => {
      if (!request || !Array.isArray(request.items)) throw new Error('参数非法')
      return applyFolderLinks(request)
    }
  )

  ipcMain.handle(IPC.aiFolderLinksUndo, (): Promise<AiFolderLinkUndoResult> => undoFolderLinks())

  ipcMain.handle(IPC.aiFolderLinksUndoInfo, (): AiFolderLinkUndoInfo => folderLinkUndoInfo())

  ipcMain.handle(
    IPC.aiFileOpsPlan,
    (_event, request: AiFileOpsPlanRequest): Promise<AiFileOpsPlanResult> => {
      if (
        !request ||
        typeof request.scopeDir !== 'string' ||
        !Array.isArray(request.messages)
      ) {
        throw new Error('参数非法')
      }
      return planFileOps(requireAiConfig(), request)
    }
  )

  ipcMain.handle(
    IPC.aiFileOpsApply,
    (_event, request: AiFileOpsApplyRequest): Promise<AiFileOpsApplyResult> => {
      if (!request || !Array.isArray(request.items)) throw new Error('参数非法')
      return applyFileOps(request)
    }
  )

  ipcMain.handle(IPC.aiFileOpsUndo, (): Promise<AiFileOpsUndoResult> => undoFileOps())

  ipcMain.handle(IPC.aiAbort, (_event, requestId: string): void => {
    abortChat(requestId)
  })
}
