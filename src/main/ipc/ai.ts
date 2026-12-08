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
  AiGradeRequest,
  AiLinkSuggestRequest,
  AiLinkSuggestResult,
  AiNoteDraft,
  AiQuizRequest,
  AiStatus,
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
  type AiChatConfig
} from '../services/ai-service'
import { generateQuiz, gradeQuiz } from '../services/quiz-service'
import { feynmanReview } from '../services/feynman-service'
import { vaultService } from '../services/vault-service'

const MAX_DRAFT_NOTE_CHARS = 12000
const MAX_LINK_NOTE_CHARS = 12000

function getAiStatus(): AiStatus {
  const { value, source } = resolveApiKey()
  return { hasKey: Boolean(value), model: AI_MODEL, keySource: source }
}

function requireAiConfig(): AiChatConfig {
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

  ipcMain.handle(IPC.aiChat, async (event, request: AiChatRequest): Promise<void> => {    if (!request || typeof request.requestId !== 'string' || !Array.isArray(request.messages)) {
      throw new Error('参数非法')
    }
    const sender = event.sender
    try {
      await chatWithCoach(requireAiConfig(), request, {
        onChunk: (delta) =>
          sender.send(IPC.evtAiChunk, {
            requestId: request.requestId,
            delta
          } satisfies AiChunkEvent),
        onDone: (aborted, sources) =>
          sender.send(IPC.evtAiDone, {
            requestId: request.requestId,
            aborted,
            ...(sources && sources.length > 0 ? { sources } : {})
          } satisfies AiDoneEvent)
      })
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

  ipcMain.handle(IPC.aiAbort, (_event, requestId: string): void => {
    abortChat(requestId)
  })
}
