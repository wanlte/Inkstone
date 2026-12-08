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

export interface FileContent {
  rel: string
  content: string
  mtime: number
}

export type SaveResult = { status: 'ok'; mtime: number } | { status: 'conflict' }

export interface FileChangedEvent {
  rel: string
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

export interface AiChatMessage {
  role: AiRole
  content: string
  sources?: string[]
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
}

export interface AiChunkEvent {
  requestId: string
  delta: string
}

export interface AiDoneEvent {
  requestId: string
  aborted: boolean
  sources?: string[]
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
