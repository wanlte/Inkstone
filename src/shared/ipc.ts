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
  Backlink,
  ChatSessionRecord,
  DailyReviewCandidate,
  DocSummaryRequest,
  DocSummaryResult,
  TocGenerateRequest,
  TocGenerateResult,
  EventAppendRequest,
  EventQueryOptions,
  BinaryFileContent,
  FileChangedEvent,
  FileContent,
  ImportPreview,
  IndexUpdatedEvent,
  LearningPath,
  LinkGraph,
  PluginDetail,
  PluginDraftRequest,
  PluginDraftResult,
  PluginSummary,
  PluginTestRequest,
  PluginTestResult,
  QuizGrade,
  QuizQuestion,
  RelocateImpact,
  RelocateKind,
  RelocateResult,
  SaveResult,
  SearchHit,
  TemplateInfo,
  TitleEntry,
  TreeNode,
  VaultCreateRequest,
  VaultInfo,
  VaultMeta,
  VaultOpenResult,
  VaultRecent,
  VaultSession
} from './types'
import type { VaultEvent } from './vault-events'

export const IPC = {
  vaultCurrent: 'vault:current',
  vaultOpen: 'vault:open',
  vaultOpenPath: 'vault:open-path',
  vaultRecent: 'vault:recent',
  vaultSessionGet: 'vault:session-get',
  vaultSessionSave: 'vault:session-save',
  vaultTree: 'vault:tree',
  vaultCreate: 'vault:create',
  vaultPickDir: 'vault:pick-dir',
  vaultUpdateMeta: 'vault:update-meta',
  fileRead: 'file:read',
  fileReadBinary: 'file:read-binary',
  fileCreateBinary: 'file:create-binary',
  fileReadAny: 'file:read-any',
  fileBackup: 'file:backup',
  fileWriteBinary: 'file:write-binary',
  fileSystemFont: 'file:system-font',
  fileWrite: 'file:write',
  fileCreate: 'file:create',
  fileMkdir: 'file:mkdir',
  fileRename: 'file:rename',
  fileMove: 'file:move',
  fileTrash: 'file:trash',
  fileRelocateImpact: 'file:relocate-impact',
  templateList: 'template:list',
  linksBacklinks: 'links:backlinks',
  linksTitles: 'links:titles',
  linksResolve: 'links:resolve',
  linksGraph: 'links:graph',
  linksFullGraph: 'links:full-graph',
  searchQuery: 'search:query',
  reviewDailyCandidates: 'review:daily-candidates',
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
  aiGeneratePpt: 'ai:generate-ppt',
  aiSynthesize: 'ai:synthesize',
  aiSummarizeDoc: 'ai:summarize-doc',
  tocGenerate: 'toc:generate',
  aiUsageReport: 'ai:usage-report',
  aiFolderLinksPreview: 'ai:folder-links-preview',
  aiFolderLinksApply: 'ai:folder-links-apply',
  aiFolderLinksUndo: 'ai:folder-links-undo',
  aiFolderLinksUndoInfo: 'ai:folder-links-undo-info',
  aiFileOpsPlan: 'ai:file-ops-plan',
  aiFileOpsApply: 'ai:file-ops-apply',
  aiFileOpsUndo: 'ai:file-ops-undo',
  aiAbort: 'ai:abort',
  chatSessionsLoad: 'chat:sessions-load',
  chatSessionsSave: 'chat:sessions-save',
  pluginsList: 'plugins:list',
  pluginsRead: 'plugins:read',
  pluginsToggle: 'plugins:toggle',
  pluginsCreate: 'plugins:create',
  pluginsDraft: 'plugins:draft',
  pluginsUninstall: 'plugins:uninstall',
  pluginsTestRun: 'plugins:test-run',
  eventsAppend: 'events:append',
  eventsQuery: 'events:query',
  importPick: 'import:pick',
  evtTreeChanged: 'evt:tree-changed',
  evtFileChanged: 'evt:file-changed',
  evtIndexUpdated: 'evt:index-updated',
  evtAiChunk: 'evt:ai-chunk',
  evtAiDone: 'evt:ai-done',
  evtAiError: 'evt:ai-error',
  evtPluginsChanged: 'evt:plugins-changed'
} as const

export interface Api {
  vault: {
    current(): Promise<VaultInfo | null>
    open(): Promise<VaultOpenResult | null>
    openPath(root: string): Promise<VaultOpenResult | null>
    recent(): Promise<VaultRecent[]>
    getSession(root: string): Promise<VaultSession | null>
    saveSession(root: string, session: VaultSession): Promise<void>
    tree(): Promise<TreeNode[]>
    create(request: VaultCreateRequest): Promise<string>
    pickDir(): Promise<string | null>
    updateMeta(meta: VaultMeta): Promise<VaultInfo>
  }
  file: {
    read(rel: string): Promise<FileContent>
    readBinary(rel: string): Promise<BinaryFileContent>
    createBinary(rel: string, data: ArrayBuffer): Promise<{ rel: string; mtime: number }>
    readAny(rel: string): Promise<BinaryFileContent>
    backup(rel: string): Promise<string | null>
    writeBinary(rel: string, data: ArrayBuffer, baseMtime: number | null): Promise<SaveResult>
    systemFont(): Promise<ArrayBuffer | null>
    write(rel: string, content: string, baseMtime: number | null): Promise<SaveResult>
    create(rel: string, content: string): Promise<FileContent>
    mkdir(rel: string): Promise<void>
    rename(rel: string, newName: string, updateLinks: boolean): Promise<RelocateResult>
    move(rel: string, targetDir: string, updateLinks: boolean): Promise<RelocateResult>
    trash(rel: string): Promise<void>
    relocateImpact(rel: string, kind: RelocateKind): Promise<RelocateImpact>
  }
  templates: {
    list(): Promise<TemplateInfo[]>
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
  review: {
    dailyCandidates(): Promise<DailyReviewCandidate[]>
  }
  plugins: {
    list(): Promise<PluginSummary[]>
    read(slug: string): Promise<PluginDetail>
    toggle(slug: string, enabled: boolean): Promise<void>
    create(markdown: string): Promise<PluginSummary>
    draft(request: PluginDraftRequest): Promise<PluginDraftResult>
    uninstall(slug: string): Promise<void>
    testRun(request: PluginTestRequest): Promise<PluginTestResult>
  }
  import: {
    pick(): Promise<ImportPreview | null>
  }
  chatSessions: {
    load(root: string): Promise<ChatSessionRecord[]>
    save(root: string, sessions: ChatSessionRecord[]): Promise<void>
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
    synthesize(request: AiSynthesizeRequest): Promise<AiSynthesisResult>
    summarizeDoc(request: DocSummaryRequest): Promise<DocSummaryResult>
    generatePpt(request: AiPptRequest): Promise<AiPptOutline>
    usageReport(): Promise<AiUsageReport>
    folderLinksPreview(dir: string): Promise<AiFolderLinkPreview>
    folderLinksApply(request: AiFolderLinkApplyRequest): Promise<AiFolderLinkApplyResult>
    folderLinksUndo(): Promise<AiFolderLinkUndoResult>
    folderLinksUndoInfo(): Promise<AiFolderLinkUndoInfo>
    fileOpsPlan(request: AiFileOpsPlanRequest): Promise<AiFileOpsPlanResult>
    fileOpsApply(request: AiFileOpsApplyRequest): Promise<AiFileOpsApplyResult>
    fileOpsUndo(): Promise<AiFileOpsUndoResult>
    abort(requestId: string): Promise<void>
    events: {
      onChunk(cb: (event: AiChunkEvent) => void): () => void
      onDone(cb: (event: AiDoneEvent) => void): () => void
      onError(cb: (event: AiErrorEvent) => void): () => void
    }
  }
  toc: {
    generate(request: TocGenerateRequest): Promise<TocGenerateResult>
  }
  events: {
    append(request: EventAppendRequest): Promise<void>
    query(options?: EventQueryOptions): Promise<VaultEvent[]>
    onTreeChanged(cb: () => void): () => void
    onFileChanged(cb: (event: FileChangedEvent) => void): () => void
    onIndexUpdated(cb: (event: IndexUpdatedEvent) => void): () => void
    onPluginsChanged(cb: () => void): () => void
  }
}
