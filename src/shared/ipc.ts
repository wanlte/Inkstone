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
  Backlink,
  FileChangedEvent,
  FileContent,
  IndexUpdatedEvent,
  LearningPath,
  LinkGraph,
  QuizGrade,
  QuizQuestion,
  SaveResult,
  SearchHit,
  TitleEntry,
  TreeNode,
  VaultInfo,
  VaultOpenResult
} from './types'

export const IPC = {
  vaultCurrent: 'vault:current',
  vaultOpen: 'vault:open',
  vaultTree: 'vault:tree',
  fileRead: 'file:read',
  fileWrite: 'file:write',
  linksBacklinks: 'links:backlinks',
  linksTitles: 'links:titles',
  linksResolve: 'links:resolve',
  linksGraph: 'links:graph',
  linksFullGraph: 'links:full-graph',
  searchQuery: 'search:query',
  aiStatus: 'ai:status',
  aiSetKey: 'ai:set-key',
  aiConfigInfo: 'ai:config-info',
  aiOpenConfig: 'ai:open-config',
  aiGeneratePath: 'ai:generate-path',
  aiChat: 'ai:chat',
  aiDraftNote: 'ai:draft-note',
  aiSuggestLinks: 'ai:suggest-links',
  aiGenerateQuiz: 'ai:generate-quiz',
  aiGradeQuiz: 'ai:grade-quiz',
  aiFeynman: 'ai:feynman',
  aiAbort: 'ai:abort',
  evtTreeChanged: 'evt:tree-changed',
  evtFileChanged: 'evt:file-changed',
  evtIndexUpdated: 'evt:index-updated',
  evtAiChunk: 'evt:ai-chunk',
  evtAiDone: 'evt:ai-done',
  evtAiError: 'evt:ai-error'
} as const

export interface Api {
  vault: {
    current(): Promise<VaultInfo | null>
    open(): Promise<VaultOpenResult | null>
    tree(): Promise<TreeNode[]>
  }
  file: {
    read(rel: string): Promise<FileContent>
    write(rel: string, content: string, baseMtime: number | null): Promise<SaveResult>
  }
  links: {
    backlinks(rel: string): Promise<Backlink[]>
    titles(): Promise<TitleEntry[]>
    resolve(sourceRel: string, target: string): Promise<string | null>
    graph(rel: string, depth?: number): Promise<LinkGraph>
    fullGraph(): Promise<LinkGraph>
  }
  search: {
    query(query: string): Promise<SearchHit[]>
  }
  ai: {
    status(): Promise<AiStatus>
    setKey(key: string | null): Promise<AiStatus>
    configInfo(): Promise<AiConfigInfo>
    openConfig(): Promise<void>
    generatePath(scopeDir: string): Promise<LearningPath>
    chat(request: AiChatRequest): Promise<void>
    draftNote(request: AiDraftRequest): Promise<AiNoteDraft>
    suggestLinks(request: AiLinkSuggestRequest): Promise<AiLinkSuggestResult>
    generateQuiz(request: AiQuizRequest): Promise<QuizQuestion[]>
    gradeQuiz(request: AiGradeRequest): Promise<QuizGrade>
    feynman(request: AiFeynmanRequest): Promise<AiFeynmanResult>
    abort(requestId: string): Promise<void>
    events: {
      onChunk(cb: (event: AiChunkEvent) => void): () => void
      onDone(cb: (event: AiDoneEvent) => void): () => void
      onError(cb: (event: AiErrorEvent) => void): () => void
    }
  }
  events: {
    onTreeChanged(cb: () => void): () => void
    onFileChanged(cb: (event: FileChangedEvent) => void): () => void
    onIndexUpdated(cb: (event: IndexUpdatedEvent) => void): () => void
  }
}
