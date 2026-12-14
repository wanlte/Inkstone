export interface VaultInfo {
  root: string
  name: string
}

export type TreeNode =
  | { type: 'dir'; name: string; path: string; children: TreeNode[] }
  | { type: 'file'; name: string; path: string }

export interface VaultOpenResult {
  info: VaultInfo
  tree: TreeNode[]
}

export interface VaultRecent {
  root: string
  name: string
  exists: boolean
  remark?: string
  intro?: string
}

export interface VaultMeta {
  name: string
  remark: string
  intro: string
}

export interface VaultCreateRequest {
  dir: string
  meta: VaultMeta
}

export interface VaultSession {
  tabs: string[]
  active: string | null
  scopeDir: string
}

export interface FileContent {
  rel: string
  content: string
  mtime: number
}

/** 只读文档的二进制内容，通过 IPC 结构化克隆传输 */
export interface BinaryFileContent {
  rel: string
  data: ArrayBuffer
  mtime: number
  size: number
}

export type SaveResult = { status: 'ok'; mtime: number } | { status: 'conflict' }

export interface FileChangedEvent {
  rel: string
}

export type RelocateKind = 'rename' | 'move'

export interface RelocateImpact {
  affected: number
}

export interface RelocateResult {
  rel: string
  affected: number
  updated: number
  mtime: number
}

export interface TemplateInfo {
  name: string
  path: string
}

export interface TitleEntry {
  path: string
  name: string
}

export interface Backlink {
  sourcePath: string
  sourceTitle: string
  line: number
  context: string
  raw: string
  heading?: string
}

export interface SearchHit {
  path: string
  title: string
  score: number
  snippet: string
  line: number
  term?: string
}

export interface IndexUpdatedEvent {
  paths: string[]
}

export interface DailyReviewCandidate {
  path: string
  title: string
  mtime: number
  linkCount: number
}

/** 配置来源：进程环境变量 > .env 文件 > config.json */
export type AiKeySource = 'process' | 'env-file' | 'config'

export interface AiStatus {
  hasKey: boolean
  model: string
  /** Key 实际生效的来源，未配置时为 null */
  keySource: AiKeySource | null
}

export interface AiConfigInfo {
  configPath: string
  envFiles: string[]
  keySource: AiKeySource | null
  baseUrl: string
  baseUrlSource: AiKeySource | null
}

export interface LearningNode {
  id: string
  title: string
  notePath: string
  why: string
  checkQuestion?: string
}

export interface LearningStage {
  name: string
  goal: string
  nodes: LearningNode[]
}

export interface LearningPath {
  title: string
  summary: string
  stages: LearningStage[]
}

export type AiRole = 'user' | 'assistant'

export interface AiUsage {
  promptTokens: number
  completionTokens: number
  cacheHitTokens: number
  cacheMissTokens: number
  costUsd: number
}

export interface AiUsageTotals {
  calls: number
  promptTokens: number
  completionTokens: number
  costUsd: number
}

export interface AiUsageReport {
  today: AiUsageTotals
  month: AiUsageTotals
  model: string
  peakNow: boolean
}

export type AiUsageKind =
  | 'chat'
  | 'path'
  | 'synthesis'
  | 'link-suggest'
  | 'folder-links'
  | 'file-ops'
  | 'quiz'
  | 'grade'
  | 'feynman'
  | 'draft'
  | 'ppt-outline'
  | 'doc-summary'
  | 'toc'

export interface AiChatMessage {
  role: AiRole
  content: string
  sources?: string[]
  citations?: AiCitationSummary
  usage?: AiUsage
  fileOps?: AiFileOpSuggestion[]
}

/** AI 对话的一个历史会话，按知识库持久化 */
export interface ChatSessionRecord {
  id: string
  title: string
  scope: 'note' | 'folder' | 'vault'
  messages: AiChatMessage[]
  createdAt: number
  updatedAt: number
}

export interface AiCitationSummary {
  cited: number
  total: number
  uncited: number
}

export interface AiCoachNode {
  title: string
  notePath: string
  checkQuestion?: string
}

export interface AiChatRequest {
  requestId: string
  scopeDir: string
  node: AiCoachNode | null
  messages: AiChatMessage[]
  pinnedSources?: string[]
  mode?: 'coach' | 'qa'
  plugin?: string
}

export interface AiChunkEvent {
  requestId: string
  delta: string
}

export interface AiDoneEvent {
  requestId: string
  aborted: boolean
  sources?: string[]
  citations?: AiCitationSummary
  usage?: AiUsage
}

export interface AiErrorEvent {
  requestId: string
  message: string
}

export interface AiDraftRequest {
  rel: string
  node: AiCoachNode | null
}

export interface AiNoteDraft {
  summary: string
  content: string
}

export interface AiLinkSuggestRequest {
  rel: string
  content: string
}

export interface AiLinkSuggestion {
  path: string
  title: string
  reason: string
}

export interface AiLinkSuggestResult {
  related: AiLinkSuggestion[]
}

export interface AiFolderLinkSuggestion {
  from: string
  to: string
  title: string
  reason: string
  kind: 'inline' | 'related'
  snippet: string
}

export interface AiFolderLinkGroup {
  rel: string
  suggestions: AiFolderLinkSuggestion[]
}

export interface AiFolderLinkPreview {
  dir: string
  groups: AiFolderLinkGroup[]
  analyzed: number
  skipped: number
  usage?: AiUsage
}

export interface AiFolderLinkApplyItem {
  from: string
  to: string
  reason: string
}

export interface AiFolderLinkApplyRequest {
  dir: string
  items: AiFolderLinkApplyItem[]
}

export interface AiFolderLinkApplyResult {
  applied: number
  skipped: number
  files: string[]
}

export interface AiFolderLinkUndoInfo {
  available: boolean
  dir: string
  files: number
}

export interface AiFolderLinkUndoResult {
  restored: number
  skipped: number
  files: string[]
}

export type AiFileOpKind = 'create' | 'update' | 'append' | 'move'

export interface AiFileOpSuggestion {
  kind: AiFileOpKind
  path: string
  to?: string
  content?: string
  reason: string
  summary?: string
  mtime?: number
}

export interface AiFileOpsPlanRequest {
  scopeDir: string
  node: AiCoachNode | null
  messages: AiChatMessage[]
}

export interface AiFileOpsPlanResult {
  reply: string
  operations: AiFileOpSuggestion[]
  sources: string[]
  rejected: number
  usage?: AiUsage
}

export interface AiFileOpsApplyItem {
  kind: AiFileOpKind
  path: string
  to?: string
  content?: string
  mtime?: number
}

export interface AiFileOpsApplyRequest {
  items: AiFileOpsApplyItem[]
}

export interface AiFileOpsMove {
  from: string
  to: string
  mtime: number
}

export interface AiFileOpsApplyResult {
  applied: number
  skipped: number
  files: string[]
  moves: AiFileOpsMove[]
}

export interface AiFileOpsUndoResult {
  restored: number
  skipped: number
  files: string[]
  moves: AiFileOpsMove[]
}

export interface LinkGraphNode {
  path: string
  title: string
}

export interface LinkGraphEdge {
  source: string
  target: string
}

export interface LinkGraph {
  nodes: LinkGraphNode[]
  edges: LinkGraphEdge[]
}

export interface QuizQuestion {
  id: string
  question: string
  notePath?: string
  referenceAnswer: string
}

export type QuizVerdict = 'correct' | 'partial' | 'wrong'

export interface QuizGrade {
  verdict: QuizVerdict
  feedback: string
  missing: string[]
}

export interface AiQuizRequest {
  scopeDir: string
  node: AiCoachNode
}

export interface AiGradeRequest {
  nodeTitle: string
  question: string
  referenceAnswer: string
  answer: string
}

export interface AiFeynmanRequest {
  rel: string
  nodeTitle: string
  answer: string
}

export interface AiFeynmanResult {
  gaps: string[]
  feedback: string
  appendix: string
}

export type SynthesisKind = 'summary' | 'interview'

export interface AiSynthesizeRequest {
  paths: string[]
  query: string
  kind: SynthesisKind
}

export interface AiSynthesisResult {
  title: string
  content: string
  citedSources: string[]
  uncitedParagraphs: number
  noteCount: number
  usage?: AiUsage
}

/** AI 生成 PPT 的请求：主题 + 页数 + 可选参考笔记 */
export interface AiPptRequest {
  topic: string
  slideCount: number
  /** 可选：从知识库笔记汲取素材（相对路径） */
  paths?: string[]
}

/** 单页幻灯片大纲 */
export interface AiPptSlide {
  title: string
  bullets: string[]
}

/** AI 返回的 PPT 结构化大纲 */
export interface AiPptOutline {
  title: string
  subtitle: string
  slides: AiPptSlide[]
  usage?: AiUsage
}

export type PluginKind = 'prompt' | 'capability'

export interface PluginSummary {
  slug: string
  name: string
  intro: string
  version: string
  triggers: string[]
  inputFields: string[]
  depends: string[]
  kind: PluginKind
  builtin: boolean
  enabled: boolean
  valid: boolean
  errors: string[]
}

export interface PluginDetail extends PluginSummary {
  markdown: string
  systemPrompt: string
  outputTemplate: string
  relPath: string | null
}

export interface PluginDraftRequest {
  name: string
  scene: string
  inputFields: string
  expectedOutput: string
  triggers: string
}

export interface PluginDraftResult {
  markdown: string
  usage?: AiUsage
}

export interface PluginTestRequest {
  slug: string
  input: string
}

export interface PluginTestResult {
  reply: string
  sources: string[]
  usage?: AiUsage
}

export interface ImportPreview {
  sourcePath: string
  name: string
  intro: string
  content: string
}

export interface EventAppendRequest {
  type: 'import' | 'reuse'
  input: string
  output: string
  sources: string[]
}

export interface EventQueryOptions {
  limit?: number
  source?: string
}

export interface DocSummaryRequest {
  text: string
  sourceRel: string
}

export interface DocSummaryResult {
  conclusion: string
  points: string[]
  terms: Array<{ term: string; meaning: string }>
  questions: string[]
  calls: number
  usage?: AiUsage
}

/** AI 目录请求：正文由渲染进程抽取后传入（沿用 doc-summary 范式） */
export interface TocGenerateRequest {
  text: string
  sourceRel: string
  kind: 'markdown' | 'html' | 'pdf' | 'word' | 'ppt'
}

export interface TocGenerateResult {
  items: Array<{ title: string; level: number; sourceTitle: string }>
  calls: number
  usage?: AiUsage
}
