import { create } from 'zustand'
import type {
  AiChatMessage,
  AiChunkEvent,
  AiConfigInfo,
  AiDoneEvent,
  AiErrorEvent,
  AiNoteDraft,
  AiStatus,
  LearningNode,
  LearningPath,
  QuizVerdict,
  TreeNode
} from '@shared/types'
import {
  PROGRESS_FILE,
  PROGRESS_MARKER,
  buildProgressFromPath,
  completedNodeIds,
  mergeDone,
  parseProgress,
  progressToPath,
  serializeProgress,
  type LearningProgress
} from '@shared/progress'
import { logPath, mistakePath, scopeLabel } from '@shared/app-files'
import {
  LOG_MARKER,
  appendToLog,
  formatTimestamp,
  pairChatTurns,
  parseLog,
  serializeLogChat,
  serializeLogQuiz,
  type LogEntry,
  type LogQuizEntry
} from '@shared/learning-log'
import {
  MISTAKE_MARKER,
  buildMixedQuestions,
  cardId,
  dueCards,
  nextReview,
  parseMistakeBook,
  toIsoDate,
  upsertMistakeCards,
  type MistakeCard
} from '@shared/mistake-book'
import { SKIPPED_ANSWER, advanceQuiz, summarizeQuiz, type QuizSession } from '@shared/quiz'
import { api } from '../api'
import { writeManagedFile } from '../lib/managed-file'
import { refreshTitles } from '../lib/titles'
import { useDocStore } from './docStore'
import { useVaultStore } from './vaultStore'

function collectDirPaths(nodes: TreeNode[], into: Set<string>): Set<string> {
  for (const node of nodes) {
    if (node.type !== 'dir') continue
    into.add(node.path)
    collectDirPaths(node.children, into)
  }
  return into
}

interface SaveProgressResult {
  ok: boolean
  error?: string
}

interface FeynmanSession {
  nodeTitle: string
  notePath: string
  phase: 'writing' | 'judging' | 'review' | 'done'
  gaps: string[]
  feedback: string
  appendix: string
}

let logNoticeTimer: ReturnType<typeof setTimeout> | null = null

async function writeProgressFile(progress: LearningProgress): Promise<SaveProgressResult> {
  let baseMtime: number | null = null
  try {
    const existing = await api.file.read(PROGRESS_FILE)
    if (existing.content.trim() && !existing.content.trimStart().startsWith(PROGRESS_MARKER)) {
      return { ok: false, error: '根目录已有同名的「学习进度.md」（非本应用生成），未覆盖' }
    }
    baseMtime = existing.mtime
  } catch {
    baseMtime = null
  }

  try {
    const content = serializeProgress(progress)
    let result = await api.file.write(PROGRESS_FILE, content, baseMtime)
    if (result.status === 'conflict') {
      const fresh = await api.file.read(PROGRESS_FILE).catch(() => null)
      if (!fresh) return { ok: false, error: '学习进度保存冲突，请重试' }
      result = await api.file.write(PROGRESS_FILE, content, fresh.mtime)
    }
    if (result.status !== 'ok') return { ok: false, error: '学习进度保存冲突，请重试' }
    // 自写回声被 watcher 抑制，手动补刷新
    void useVaultStore.getState().refreshTree()
    void refreshTitles()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

interface AiState {
  status: AiStatus | null
  configInfo: AiConfigInfo | null
  scopeDir: string
  pathData: LearningPath | null
  pathLoading: boolean
  pathError: string | null
  currentNode: LearningNode | null
  messages: AiChatMessage[]
  pinnedSources: string[]
  streamingText: string
  streaming: boolean
  requestId: string | null
  chatError: string | null
  completed: string[]
  restorable: boolean
  progressError: string | null
  draft: (AiNoteDraft & { rel: string }) | null
  draftLoading: boolean
  draftError: string | null
  init: () => Promise<void>
  setScope: (dir: string) => void
  saveKey: (key: string) => Promise<void>
  clearKey: () => Promise<void>
  loadConfigInfo: () => Promise<void>
  openConfig: () => Promise<void>
  generatePath: () => Promise<void>
  selectNode: (node: LearningNode) => void
  setPinnedSources: (paths: string[]) => void
  sendMessage: (text: string) => Promise<void>
  stop: () => void
  handleChunk: (event: AiChunkEvent) => void
  handleDone: (event: AiDoneEvent) => void
  handleError: (event: AiErrorEvent) => void
  loadProgress: () => Promise<void>
  persistProgress: () => Promise<void>
  toggleNodeDone: (nodeId: string) => Promise<void>
  restoreProgress: () => Promise<void>
  resetForVault: () => void
  draftNote: () => Promise<void>
  discardDraft: () => void
  applyDraft: () => Promise<void>
  quiz: QuizSession | null
  quizError: string | null
  quizNotice: string | null
  logSaving: boolean
  logNotice: string | null
  reviewAll: MistakeCard[]
  reviewDue: MistakeCard[]
  reviewLoading: boolean
  reviewError: string | null
  logEntries: LogEntry[]
  feynman: FeynmanSession | null
  feynmanError: string | null
  feynmanNotice: string | null
  saveChatToLog: () => Promise<void>
  saveSessionToLog: () => Promise<void>
  loadLogStats: () => Promise<void>
  startQuiz: (node: LearningNode) => Promise<void>
  regenerateQuiz: () => Promise<void>
  submitQuizAnswer: (answer: string) => Promise<void>
  nextQuizQuestion: () => void
  finishQuiz: () => Promise<void>
  closeQuiz: () => void
  loadReviewQueue: () => Promise<void>
  startReview: (card: MistakeCard) => void
  skipQuizQuestion: () => void
  startMixedQuiz: () => void
  startFeynman: () => void
  submitFeynman: (answer: string) => Promise<void>
  applyFeynman: () => Promise<void>
  closeFeynman: () => void
}

export const useAiStore = create<AiState>((set, get) => ({
  status: null,
  configInfo: null,
  scopeDir: '',
  pathData: null,
  pathLoading: false,
  pathError: null,
  currentNode: null,
  messages: [],
  pinnedSources: [],
  streamingText: '',
  streaming: false,
  requestId: null,
  chatError: null,
  completed: [],
  restorable: false,
  progressError: null,
  draft: null,
  draftLoading: false,
  draftError: null,
  quiz: null,
  quizError: null,
  quizNotice: null,
  logSaving: false,
  logNotice: null,
  reviewAll: [],
  reviewDue: [],
  reviewLoading: false,
  reviewError: null,
  logEntries: [],
  feynman: null,
  feynmanError: null,
  feynmanNotice: null,

  async init() {
    try {
      const [status, configInfo] = await Promise.all([api.ai.status(), api.ai.configInfo()])
      set({ status, configInfo })
    } catch {
      // 主进程未就绪时保持空状态
    }
  },

  setScope(dir) {
    set({
      scopeDir: dir,
      pathData: null,
      pathError: null,
      currentNode: null,
      messages: [],
      pinnedSources: [],
      streamingText: '',
      chatError: null,
      completed: [],
      progressError: null,
      quiz: null,
      quizError: null,
      quizNotice: null,
      reviewAll: [],
      reviewDue: [],
      reviewError: null,
      logEntries: [],
      feynman: null,
      feynmanError: null,
      feynmanNotice: null
    })
    void get().loadReviewQueue()
    void get().loadLogStats()
  },

  async saveKey(key) {
    const status = await api.ai.setKey(key.trim() || null)
    set({ status })
    void get().loadConfigInfo()
  },

  async clearKey() {
    const status = await api.ai.setKey(null)
    set({ status })
    void get().loadConfigInfo()
  },

  async loadConfigInfo() {
    try {
      set({ configInfo: await api.ai.configInfo() })
    } catch {
      // 读取失败时保留上一次展示
    }
  },

  async openConfig() {
    await api.ai.openConfig()
  },

  async generatePath() {
    const { scopeDir, status, pathLoading, streaming } = get()
    if (pathLoading || streaming) return
    if (!status?.hasKey) {
      set({ pathError: '请先配置 DeepSeek API Key' })
      return
    }
    set({ pathLoading: true, pathError: null })
    try {
      const pathData = await api.ai.generatePath(scopeDir)
      let progress = buildProgressFromPath(pathData, scopeDir)
      try {
        const existing = await api.file.read(PROGRESS_FILE)
        progress = mergeDone(progress, parseProgress(existing.content))
      } catch {
        // 无进度文件时从头开始
      }
      const saved = await writeProgressFile(progress)
      set({
        pathData,
        pathLoading: false,
        currentNode: null,
        messages: [],
        streamingText: '',
        chatError: null,
        completed: completedNodeIds(progress),
        progressError: saved.ok ? null : (saved.error ?? '学习进度保存失败'),
        restorable: saved.ok ? true : get().restorable
      })
    } catch (err) {
      set({ pathLoading: false, pathError: err instanceof Error ? err.message : String(err) })
    }
  },

  selectNode(node) {
    const seed: AiChatMessage[] = node.checkQuestion
      ? [{ role: 'assistant', content: `先检验一下你的理解：${node.checkQuestion}` }]
      : []
    set({
      currentNode: node,
      messages: seed,
      streamingText: '',
      streaming: false,
      requestId: null,
      chatError: null
    })
    if (node.notePath) {
      void useDocStore.getState().openFile(node.notePath)
    }
  },

  setPinnedSources(paths) {
    const unique = [...new Set(paths.filter((rel) => typeof rel === 'string' && rel.trim()))]
    set({ pinnedSources: unique.slice(0, 5) })
  },

  async sendMessage(text) {
    const trimmed = text.trim()
    const { status, currentNode, scopeDir, streaming, messages, pinnedSources } = get()
    if (!trimmed || streaming) return
    if (!status?.hasKey) {
      set({ chatError: '请先配置 DeepSeek API Key' })
      return
    }
    if (!currentNode) {
      set({ chatError: '请先在路径中选择一个学习节点' })
      return
    }

    const requestId = crypto.randomUUID()
    const nextMessages: AiChatMessage[] = [...messages, { role: 'user', content: trimmed }]
    set({ messages: nextMessages, streaming: true, streamingText: '', requestId, chatError: null })
    try {
      await api.ai.chat({
        requestId,
        scopeDir,
        node: {
          title: currentNode.title,
          notePath: currentNode.notePath,
          checkQuestion: currentNode.checkQuestion
        },
        messages: nextMessages,
        pinnedSources
      })
    } catch (err) {
      if (get().requestId === requestId) {
        set({
          streaming: false,
          requestId: null,
          chatError: err instanceof Error ? err.message : String(err)
        })
      }
    }
  },

  stop() {
    const { requestId } = get()
    if (requestId) void api.ai.abort(requestId)
  },

  handleChunk(event) {
    if (event.requestId !== get().requestId) return
    set((state) => ({ streamingText: state.streamingText + event.delta }))
  },

  handleDone(event) {
    if (event.requestId !== get().requestId) return
    const { streamingText } = get()
    const content = streamingText || (event.aborted ? '' : '（AI 没有返回内容）')
    const messages = content
      ? [
          ...get().messages,
          {
            role: 'assistant' as const,
            content,
            ...(event.sources && event.sources.length > 0 ? { sources: event.sources } : {}),
            ...(event.citations ? { citations: event.citations } : {}),
            ...(event.usage ? { usage: event.usage } : {})
          }
        ]
      : get().messages
    set({ messages, streamingText: '', streaming: false, requestId: null })
  },

  handleError(event) {
    if (event.requestId !== get().requestId) return
    set({ streaming: false, requestId: null, streamingText: '', chatError: event.message })
  },

  async loadProgress() {
    try {
      const data = await api.file.read(PROGRESS_FILE)
      set({ restorable: Boolean(parseProgress(data.content)) })
    } catch {
      set({ restorable: false })
    }
  },

  async persistProgress() {
    const { pathData, scopeDir, completed } = get()
    if (!pathData) return
    const progress = buildProgressFromPath(pathData, scopeDir, new Set(completed))
    const saved = await writeProgressFile(progress)
    set({
      progressError: saved.ok ? null : (saved.error ?? '学习进度保存失败'),
      restorable: saved.ok ? true : get().restorable
    })
  },

  async toggleNodeDone(nodeId) {
    const { completed } = get()
    const next = completed.includes(nodeId)
      ? completed.filter((id) => id !== nodeId)
      : [...completed, nodeId]
    set({ completed: next })
    await get().persistProgress()
  },

  async restoreProgress() {
    try {
      const data = await api.file.read(PROGRESS_FILE)
      const parsed = parseProgress(data.content)
      if (!parsed) {
        set({ progressError: '「学习进度.md」格式无法识别' })
        return
      }
      const dirs = collectDirPaths(useVaultStore.getState().tree, new Set<string>())
      const scopeDir = parsed.scopeDir && !dirs.has(parsed.scopeDir) ? '' : parsed.scopeDir
      set({
        scopeDir,
        pathData: progressToPath(parsed),
        completed: completedNodeIds(parsed),
        currentNode: null,
        messages: [],
        streamingText: '',
        streaming: false,
        requestId: null,
        chatError: null,
        pathError: null,
        progressError: null,
        quiz: null,
        quizError: null,
        quizNotice: null
      })
      void get().loadReviewQueue()
    } catch (err) {
      set({ progressError: err instanceof Error ? err.message : String(err) })
    }
  },

  resetForVault() {
    const { streaming, requestId } = get()
    if (streaming && requestId) void api.ai.abort(requestId).catch(() => undefined)
    set({
      scopeDir: '',
      pathData: null,
      pathLoading: false,
      pathError: null,
      currentNode: null,
      messages: [],
      pinnedSources: [],
      streamingText: '',
      streaming: false,
      requestId: null,
      chatError: null,
      completed: [],
      restorable: false,
      progressError: null,
      draft: null,
      draftLoading: false,
      draftError: null,
      quiz: null,
      quizError: null,
      quizNotice: null,
      logSaving: false,
      logNotice: null,
      reviewAll: [],
      reviewDue: [],
      reviewLoading: false,
      reviewError: null,
      logEntries: [],
      feynman: null,
      feynmanError: null,
      feynmanNotice: null
    })
  },

  async draftNote() {
    const { currentNode, status, streaming, draftLoading } = get()
    if (streaming || draftLoading) return
    if (!currentNode?.notePath) {
      set({ draftError: '请先选择一个关联了笔记的学习节点' })
      return
    }
    if (!status?.hasKey) {
      set({ draftError: '请先配置 DeepSeek API Key' })
      return
    }
    const rel = currentNode.notePath
    set({ draftLoading: true, draftError: null })
    try {
      const draft = await api.ai.draftNote({
        rel,
        node: {
          title: currentNode.title,
          notePath: rel,
          checkQuestion: currentNode.checkQuestion
        }
      })
      set({ draft: { ...draft, rel }, draftLoading: false })
    } catch (err) {
      set({ draftLoading: false, draftError: err instanceof Error ? err.message : String(err) })
    }
  },

  discardDraft() {
    set({ draft: null, draftError: null })
  },

  async applyDraft() {
    const { draft } = get()
    if (!draft) return
    if (useDocStore.getState().isDirtyPath(draft.rel)) {
      set({ draftError: '该笔记有未保存修改，请先保存或放弃修改' })
      return
    }
    try {
      const current = await api.file.read(draft.rel)
      const result = await api.file.write(draft.rel, draft.content, current.mtime)
      if (result.status === 'conflict') {
        set({ draftError: '文件已被外部修改，请重新生成提案' })
        return
      }
      await useDocStore.getState().refreshBufferFromDisk(draft.rel)
      set({ draft: null, draftError: null })
    } catch (err) {
      set({ draftError: err instanceof Error ? err.message : String(err) })
    }
  },

  async saveChatToLog() {
    const { messages, currentNode, scopeDir, logSaving } = get()
    if (logSaving) return

    let question = ''
    let answer = ''
    for (let i = messages.length - 1; i >= 0 && !answer; i--) {
      if (messages[i].role !== 'assistant') continue
      for (let j = i - 1; j >= 0; j--) {
        if (messages[j].role === 'user') {
          question = messages[j].content
          break
        }
      }
      if (question) answer = messages[i].content
    }

    if (!question || !answer) {
      if (logNoticeTimer !== null) clearTimeout(logNoticeTimer)
      set({ logNotice: '先完成一轮问答再存入日志' })
      logNoticeTimer = setTimeout(() => {
        logNoticeTimer = null
        set({ logNotice: null })
      }, 3000)
      return
    }

    set({ logSaving: true, logNotice: null })
    const result = await writeManagedFile(logPath(scopeDir), LOG_MARKER, (existing) =>
      appendToLog(
        existing,
        [
          serializeLogChat({
            time: formatTimestamp(),
            nodeTitle: currentNode?.title ?? '',
            question,
            answer
          })
        ],
        scopeLabel(scopeDir)
      )
    )
    set({ logSaving: false, logNotice: result.ok ? '已存入学习日志' : (result.error ?? '存入日志失败') })
    if (result.ok) void get().loadLogStats()
    if (logNoticeTimer !== null) clearTimeout(logNoticeTimer)
    logNoticeTimer = setTimeout(() => {
      logNoticeTimer = null
      set({ logNotice: null })
    }, 3000)
  },

  async saveSessionToLog() {
    const { messages, currentNode, scopeDir, logSaving } = get()
    if (logSaving) return
    const turns = pairChatTurns(messages)
    if (turns.length === 0) {
      set({ logNotice: '先完成一轮问答再存入日志' })
      return
    }
    set({ logSaving: true, logNotice: null })
    const time = formatTimestamp()
    const result = await writeManagedFile(logPath(scopeDir), LOG_MARKER, (existing) =>
      appendToLog(
        existing,
        turns.map((turn) =>
          serializeLogChat({
            time,
            nodeTitle: currentNode?.title ?? '',
            question: turn.question,
            answer: turn.answer
          })
        ),
        scopeLabel(scopeDir)
      )
    )
    set({
      logSaving: false,
      logNotice: result.ok ? `已存入 ${turns.length} 轮对话` : (result.error ?? '存入日志失败')
    })
    if (result.ok) void get().loadLogStats()
    if (logNoticeTimer !== null) clearTimeout(logNoticeTimer)
    logNoticeTimer = setTimeout(() => {
      logNoticeTimer = null
      set({ logNotice: null })
    }, 3000)
  },

  async startQuiz(node) {
    const { status, streaming, pathLoading, quiz, scopeDir } = get()
    if (streaming || pathLoading) return
    if (quiz && quiz.phase !== 'finished') return
    if (!status?.hasKey) {
      set({ quizError: '请先配置 DeepSeek API Key' })
      return
    }

    set({
      quizError: null,
      quizNotice: null,
      quiz: {
        mode: 'quiz',
        nodeTitle: node.title,
        notePath: node.notePath,
        questions: [],
        answers: [],
        grades: [],
        index: 0,
        phase: 'loading'
      }
    })

    try {
      const questions = await api.ai.generateQuiz({
        scopeDir,
        node: { title: node.title, notePath: node.notePath, checkQuestion: node.checkQuestion }
      })
      const current = get().quiz
      if (!current || current.phase !== 'loading') return
      set({
        quiz: {
          ...current,
          questions,
          answers: [],
          grades: questions.map(() => null),
          index: 0,
          phase: 'answering'
        }
      })
    } catch (err) {
      set({ quiz: null, quizError: err instanceof Error ? err.message : String(err) })
    }
  },

  async regenerateQuiz() {
    const session = get().quiz
    if (!session || session.mode !== 'quiz') return
    set({ quiz: null, quizError: null, quizNotice: null })
    await get().startQuiz({
      id: 'regenerate',
      title: session.nodeTitle,
      notePath: session.notePath,
      why: ''
    })
  },

  startMixedQuiz() {
    const { quiz, status, reviewAll } = get()
    if (quiz && quiz.phase !== 'finished') return
    if (!status?.hasKey) {
      set({ quizError: '请先配置 DeepSeek API Key' })
      return
    }
    const questions = buildMixedQuestions(reviewAll, toIsoDate(new Date()))
    if (questions.length === 0) {
      set({ quizError: '还没有错题，先在学习节点旁做一次「检验」吧' })
      return
    }
    set({
      quizError: null,
      quizNotice: null,
      quiz: {
        mode: 'mixed',
        nodeTitle: '错题综合卷',
        notePath: '',
        questions,
        answers: [],
        grades: questions.map(() => null),
        index: 0,
        phase: 'answering'
      }
    })
  },

  skipQuizQuestion() {
    const session = get().quiz
    if (!session || session.phase !== 'answering') return
    const answers = [...session.answers]
    answers[session.index] = SKIPPED_ANSWER
    const grades = [...session.grades]
    grades[session.index] = { verdict: 'wrong', feedback: '（本题已跳过，未作答）', missing: [] }
    set({ quiz: { ...session, answers, grades, phase: 'feedback' }, quizError: null })
  },

  async submitQuizAnswer(answer) {
    const session = get().quiz
    if (!session || session.phase !== 'answering') return
    const trimmed = answer.trim()
    if (!trimmed) return
    const question = session.questions[session.index]

    set({ quiz: { ...session, phase: 'grading' }, quizError: null })
    try {
      const grade = await api.ai.gradeQuiz({
        nodeTitle: session.nodeTitle,
        question: question.question,
        referenceAnswer: question.referenceAnswer,
        answer: trimmed
      })
      const current = get().quiz
      if (!current || current.phase !== 'grading' || current.index !== session.index) return
      const answers = [...current.answers]
      answers[current.index] = trimmed
      const grades = [...current.grades]
      grades[current.index] = grade
      set({ quiz: { ...current, answers, grades, phase: 'feedback' } })
    } catch (err) {
      const current = get().quiz
      if (!current) return
      set({
        quiz: { ...current, phase: 'answering' },
        quizError: err instanceof Error ? err.message : String(err)
      })
    }
  },

  nextQuizQuestion() {
    const session = get().quiz
    if (!session || session.phase !== 'feedback') return
    const next = advanceQuiz(session)
    if (next.phase === 'finished') return
    set({ quiz: next, quizError: null })
  },

  async finishQuiz() {
    const session = get().quiz
    if (!session || session.phase !== 'feedback') return
    const today = toIsoDate(new Date())
    const summary = summarizeQuiz(session)

    if (session.mode === 'review') {
      const grade = session.grades[0]
      const card = get().reviewAll.find((item) => item.meta.id === session.reviewCardId)
      if (!grade || !card) {
        set({
          quiz: { ...session, phase: 'finished' },
          quizNotice: '没有找到对应的错题卡片，未能更新复习计划'
        })
        return
      }
      const review = nextReview(card.meta.level, grade.verdict, today)
      const updated: MistakeCard = {
        ...card,
        userAnswer: session.answers[0] ?? '',
        feedback: grade.feedback,
        verdict: grade.verdict,
        meta: { ...card.meta, level: review.level, due: review.due }
      }
      const scopeDir = get().scopeDir
      const result = await writeManagedFile(mistakePath(scopeDir), MISTAKE_MARKER, (existing) =>
        upsertMistakeCards(existing, [updated], scopeLabel(scopeDir))
      )
      if (result.ok) await get().loadReviewQueue()
      set({
        quiz: { ...session, phase: 'finished' },
        quizNotice: result.ok
          ? `已更新复习计划：下次 ${review.due}（第 ${review.level} 级）`
          : (result.error ?? '更新复习计划失败')
      })
      return
    }

    if (session.mode === 'mixed') {
      const updated: MistakeCard[] = []
      session.questions.forEach((question, index) => {
        const grade = session.grades[index]
        const card = get().reviewAll.find((item) => item.meta.id === question.id)
        if (!grade || !card) return
        const review = nextReview(card.meta.level, grade.verdict, today)
        updated.push({
          ...card,
          userAnswer: session.answers[index] ?? '',
          feedback: grade.feedback,
          verdict: grade.verdict,
          meta: { ...card.meta, level: review.level, due: review.due }
        })
      })
      const scopeDir = get().scopeDir
      let result: { ok: boolean; error?: string } = { ok: true }
      if (updated.length > 0) {
        result = await writeManagedFile(mistakePath(scopeDir), MISTAKE_MARKER, (existing) =>
          upsertMistakeCards(existing, updated, scopeLabel(scopeDir))
        )
      }
      const logEntry: LogQuizEntry = {
        time: formatTimestamp(),
        nodeTitle: session.nodeTitle,
        total: summary.total,
        correct: summary.correct,
        partial: summary.partial,
        wrong: summary.wrong,
        lines: session.questions.map((question, index) => ({
          question: question.question,
          verdict: (session.grades[index]?.verdict ?? 'wrong') as QuizVerdict
        }))
      }
      const logResult = await writeManagedFile(logPath(scopeDir), LOG_MARKER, (existing) =>
        appendToLog(existing, [serializeLogQuiz(logEntry)], scopeLabel(scopeDir))
      )
      if (result.ok) await get().loadReviewQueue()
      if (logResult.ok) void get().loadLogStats()
      set({
        quiz: { ...session, phase: 'finished' },
        quizNotice: result.ok
          ? `已更新 ${updated.length} 道错题的复习计划${logResult.ok ? '；已写入学习日志' : '；日志写入失败'}`
          : (result.error ?? '更新复习计划失败')
      })
      return
    }

    const gradeLines = session.questions.map((question, index) => ({
      question: question.question,
      verdict: (session.grades[index]?.verdict ?? 'wrong') as QuizVerdict
    }))
    const logEntry: LogQuizEntry = {
      time: formatTimestamp(),
      nodeTitle: session.nodeTitle,
      total: summary.total,
      correct: summary.correct,
      partial: summary.partial,
      wrong: summary.wrong,
      lines: gradeLines
    }

    const cards: MistakeCard[] = []
    session.questions.forEach((question, index) => {
      const grade = session.grades[index]
      if (!grade || grade.verdict === 'correct') return
      const review = nextReview(0, grade.verdict, today)
      cards.push({
        meta: {
          id: cardId(question.question, session.notePath),
          level: review.level,
          due: review.due,
          ...(session.nodeTitle ? { nodeTitle: session.nodeTitle } : {}),
          ...(session.notePath ? { notePath: session.notePath } : {})
        },
        question: question.question,
        referenceAnswer: question.referenceAnswer,
        userAnswer: session.answers[index] ?? '',
        feedback: grade.feedback,
        verdict: grade.verdict,
        created: today
      })
    })

    const scopeDir = get().scopeDir
    const logResult = await writeManagedFile(logPath(scopeDir), LOG_MARKER, (existing) =>
      appendToLog(existing, [serializeLogQuiz(logEntry)], scopeLabel(scopeDir))
    )
    let mistakeResult: { ok: boolean; error?: string } = { ok: true }
    if (cards.length > 0) {
      mistakeResult = await writeManagedFile(mistakePath(scopeDir), MISTAKE_MARKER, (existing) =>
        upsertMistakeCards(existing, cards, scopeLabel(scopeDir))
      )
      if (mistakeResult.ok) await get().loadReviewQueue()
    }

    const parts: string[] = []
    if (logResult.ok) void get().loadLogStats()
    parts.push(logResult.ok ? '已写入学习日志' : `日志写入失败：${logResult.error ?? '未知错误'}`)
    if (cards.length > 0) {
      parts.push(
        mistakeResult.ok
          ? `已收录 ${cards.length} 道错题`
          : `错题本写入失败：${mistakeResult.error ?? '未知错误'}`
      )
    }
    set({ quiz: { ...session, phase: 'finished' }, quizNotice: parts.join('；') })
  },

  closeQuiz() {
    set({ quiz: null, quizError: null, quizNotice: null })
  },

  async loadReviewQueue() {
    const { scopeDir } = get()
    set({ reviewLoading: true, reviewError: null })
    try {
      let text: string | null = null
      try {
        text = (await api.file.read(mistakePath(scopeDir))).content
      } catch {
        text = null
      }
      if (text === null || !text.trim()) {
        set({ reviewAll: [], reviewDue: [], reviewLoading: false })
        return
      }
      const cards = parseMistakeBook(text)
      if (cards === null) {
        set({
          reviewAll: [],
          reviewDue: [],
          reviewLoading: false,
          reviewError: `「${mistakePath(scopeDir)}」不是本应用生成的错题本，已忽略`
        })
        return
      }
      set({
        reviewAll: cards,
        reviewDue: dueCards(cards, toIsoDate(new Date())),
        reviewLoading: false
      })
    } catch (err) {
      set({ reviewLoading: false, reviewError: err instanceof Error ? err.message : String(err) })
    }
  },

  async loadLogStats() {
    try {
      const data = await api.file.read(logPath(get().scopeDir))
      set({ logEntries: parseLog(data.content) ?? [] })
    } catch {
      set({ logEntries: [] })
    }
  },

  startFeynman() {
    const { currentNode, status, streaming, quiz, feynman } = get()
    if (streaming || quiz || feynman) return
    if (!currentNode?.notePath) {
      set({ feynmanError: '当前节点没有关联笔记，无法复述' })
      return
    }
    if (!status?.hasKey) {
      set({ feynmanError: '请先配置 DeepSeek API Key' })
      return
    }
    set({
      feynman: {
        nodeTitle: currentNode.title,
        notePath: currentNode.notePath,
        phase: 'writing',
        gaps: [],
        feedback: '',
        appendix: ''
      },
      feynmanError: null,
      feynmanNotice: null
    })
  },

  async submitFeynman(answer) {
    const session = get().feynman
    if (!session || session.phase !== 'writing' || !answer.trim()) return
    set({ feynman: { ...session, phase: 'judging' }, feynmanError: null })
    try {
      const result = await api.ai.feynman({
        rel: session.notePath,
        nodeTitle: session.nodeTitle,
        answer: answer.trim()
      })
      const current = get().feynman
      if (!current || current.phase !== 'judging') return
      set({ feynman: { ...current, phase: 'review', ...result } })
    } catch (err) {
      set({
        feynman: { ...session, phase: 'writing' },
        feynmanError: err instanceof Error ? err.message : String(err)
      })
    }
  },

  async applyFeynman() {
    const session = get().feynman
    if (!session || session.phase !== 'review') return
    const rel = session.notePath
    if (useDocStore.getState().isDirtyPath(rel)) {
      set({ feynmanError: '该笔记有未保存修改，请先保存或放弃修改' })
      return
    }
    try {
      const append = (text: string): string => `${text.trimEnd()}\n\n${session.appendix}\n`
      const current = await api.file.read(rel)
      let result = await api.file.write(rel, append(current.content), current.mtime)
      if (result.status === 'conflict') {
        const fresh = await api.file.read(rel)
        result = await api.file.write(rel, append(fresh.content), fresh.mtime)
      }
      if (result.status !== 'ok') {
        set({ feynmanError: '文件已被外部修改，请重试' })
        return
      }
      await useDocStore.getState().refreshBufferFromDisk(rel)
      set({
        feynman: { ...session, phase: 'done' },
        feynmanNotice: '已追加到笔记末尾',
        feynmanError: null
      })
    } catch (err) {
      set({ feynmanError: err instanceof Error ? err.message : String(err) })
    }
  },

  closeFeynman() {
    set({ feynman: null, feynmanError: null, feynmanNotice: null })
  },

  startReview(card) {
    const { quiz, status } = get()
    if (quiz) return
    if (!status?.hasKey) {
      set({ reviewError: '请先配置 DeepSeek API Key' })
      return
    }
    set({
      quizError: null,
      quizNotice: null,
      quiz: {
        mode: 'review',
        nodeTitle: card.meta.nodeTitle ?? '',
        notePath: card.meta.notePath ?? '',
        reviewCardId: card.meta.id,
        questions: [
          {
            id: card.meta.id,
            question: card.question,
            referenceAnswer: card.referenceAnswer,
            ...(card.meta.notePath ? { notePath: card.meta.notePath } : {})
          }
        ],
        answers: [],
        grades: [null],
        index: 0,
        phase: 'answering'
      }
    })
  }
}))
