import { IPC } from '../../shared/ipc'
import {
  MAX_FOLDER_LINK_EDGES,
  MAX_FOLDER_LINK_FILES,
  applyFolderLinkEdits,
  linkTargetFor,
  parseFolderLinkEdges,
  type FolderLinkEdit
} from '../../shared/folder-links'
import type {
  AiFolderLinkApplyRequest,
  AiFolderLinkApplyResult,
  AiFolderLinkGroup,
  AiFolderLinkPreview,
  AiFolderLinkSuggestion,
  AiFolderLinkUndoInfo,
  AiFolderLinkUndoResult,
  AiUsage
} from '../../shared/types'
import { extractLinks, normalizeTarget } from '../../shared/wikilink'
import { findUnlinkedOccurrence } from '../../shared/link-mentions'
import { isManagedFile } from '../../shared/app-files'
import { broadcast } from '../lib/broadcast'
import {
  hashContent,
  listMarkdownFiles,
  readTextFile,
  resolveInsideVault,
  writeTextFileAtomic
} from '../lib/fs-utils'
import { indexUpsert } from './indexer'
import { recordRawUsage } from './usage-service'
import { vaultService } from './vault-service'
import { vaultWatcher } from './watcher'
import type { AiChatConfig } from './ai-service'

const MAX_PROMPT_CHARS = 18000
const MAX_EXCERPT_CHARS = 240
const REQUEST_TIMEOUT_MS = 180000

const FOLDER_LINK_SYSTEM_PROMPT = `你是「本地知识库」应用里的链接规划助手。用户给出一个文件夹里的笔记清单，你要找出应当互相链接的笔记对，让知识形成网络。

要求：
1. from 和 to 必须从笔记清单的路径中原样选择，不要编造路径，也不要让 from 与 to 相同。
2. 只推荐语义相关、存在前置/延伸关系、或讨论同一主题的笔记；宁缺毋滥。
3. 每篇笔记最多 2 条出链，总链接数不超过 20 条。
4. 不要推荐已经存在的链接（清单里会标明已链接目标）。
5. reason 用一句简体中文说明两篇笔记为什么相关。
6. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"links":[{"from":"来源笔记路径","to":"目标笔记路径","reason":"相关性说明"}]}`

interface FolderCandidate {
  rel: string
  title: string
  content: string
  excerpt: string
  linked: string[]
}

interface LastBatchFile {
  rel: string
  before: string
  after: string
}

interface LastBatch {
  dir: string
  at: number
  files: LastBatchFile[]
}

let lastBatch: LastBatch | null = null

function baseName(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

function linkedKeys(content: string): Set<string> {
  const keys = new Set<string>()
  for (const link of extractLinks(content)) {
    const normalized = normalizeTarget(link.target).toLowerCase()
    if (!normalized) continue
    keys.add(normalized)
    keys.add(normalized.slice(normalized.lastIndexOf('/') + 1))
  }
  return keys
}

function snippetAt(content: string, index: number, length: number): string {
  const start = Math.max(0, index - 24)
  const end = Math.min(content.length, index + length + 24)
  const body = content.slice(start, end).replace(/\s+/g, ' ').trim()
  return `${start > 0 ? '…' : ''}${body}${end < content.length ? '…' : ''}`
}

function extractApiMessage(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } }
    return parsed.error?.message ?? ''
  } catch {
    return ''
  }
}

async function loadCandidates(root: string, dir: string): Promise<FolderCandidate[]> {
  const rels = (await listMarkdownFiles(root, dir)).filter((rel) => !isManagedFile(rel))
  if (rels.length < 2) throw new Error('该文件夹下至少需要两篇笔记才能建立链接')
  if (rels.length > MAX_FOLDER_LINK_FILES) {
    throw new Error(
      `该文件夹下有 ${rels.length} 篇笔记，一次最多分析 ${MAX_FOLDER_LINK_FILES} 篇，请选择更小的文件夹`
    )
  }

  const candidates: FolderCandidate[] = []
  for (const rel of rels) {
    let content = ''
    try {
      content = await readTextFile(resolveInsideVault(root, rel))
    } catch {
      continue
    }
    const excerpt = content.replace(/\s+/g, ' ').trim().slice(0, MAX_EXCERPT_CHARS)
    const linked = [...linkedKeys(content)].slice(0, 12)
    candidates.push({ rel, title: baseName(rel), content, excerpt, linked })
  }
  if (candidates.length < 2) throw new Error('可读笔记不足两篇，无法建立链接')
  return candidates
}

export async function previewFolderLinks(
  config: AiChatConfig,
  dir: string
): Promise<AiFolderLinkPreview> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  const candidates = await loadCandidates(root, dir)

  const lines: string[] = []
  let budget = MAX_PROMPT_CHARS
  for (const candidate of candidates) {
    const linkedLine =
      candidate.linked.length > 0 ? `｜已链接：${candidate.linked.join('、')}` : '｜已链接：（无）'
    const line = `- ${candidate.rel}｜${candidate.title}｜${candidate.excerpt}${linkedLine}`
    if (budget - line.length < 0) break
    budget -= line.length + 1
    lines.push(line)
  }

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: FOLDER_LINK_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `文件夹：${dir || '（根目录）'}\n\n笔记清单：\n${lines.join('\n')}`
        }
      ],
      stream: false,
      temperature: 0.2,
      max_tokens: 2000,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const apiMessage = extractApiMessage(text)
    throw new Error(`DeepSeek 请求失败（${response.status}）：${apiMessage || text.slice(0, 200)}`)
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: unknown
  }
  const usage: AiUsage | null = recordRawUsage('folder-links', config.model, payload.usage)
  const edges = parseFolderLinkEdges(
    payload.choices?.[0]?.message?.content ?? '',
    new Set(candidates.map((candidate) => candidate.rel)),
    MAX_FOLDER_LINK_EDGES
  )

  const byRel = new Map(candidates.map((candidate) => [candidate.rel, candidate]))
  const groups = new Map<string, AiFolderLinkSuggestion[]>()
  let skipped = 0

  for (const edge of edges) {
    const from = byRel.get(edge.from)
    const to = byRel.get(edge.to)
    if (!from || !to) continue

    const targetKey = normalizeTarget(edge.to).toLowerCase()
    const linked = linkedKeys(from.content)
    if (linked.has(targetKey) || linked.has(targetKey.slice(targetKey.lastIndexOf('/') + 1))) {
      skipped++
      continue
    }

    const index = findUnlinkedOccurrence(from.content, to.title)
    const suggestion: AiFolderLinkSuggestion = {
      from: edge.from,
      to: edge.to,
      title: to.title,
      reason: edge.reason,
      kind: index >= 0 ? 'inline' : 'related',
      snippet:
        index >= 0
          ? snippetAt(from.content, index, to.title.length)
          : `正文未提到「${to.title}」，将追加到文末「相关笔记」`
    }
    const list = groups.get(edge.from)
    if (list) list.push(suggestion)
    else groups.set(edge.from, [suggestion])
  }

  const resultGroups: AiFolderLinkGroup[] = []
  for (const candidate of candidates) {
    const suggestions = groups.get(candidate.rel)
    if (suggestions && suggestions.length > 0) {
      resultGroups.push({ rel: candidate.rel, suggestions })
    }
  }

  return {
    dir,
    groups: resultGroups,
    analyzed: candidates.length,
    skipped,
    ...(usage ? { usage } : {})
  }
}

export function folderLinkUndoInfo(): AiFolderLinkUndoInfo {
  return lastBatch
    ? { available: true, dir: lastBatch.dir, files: lastBatch.files.length }
    : { available: false, dir: '', files: 0 }
}

export async function applyFolderLinks(
  request: AiFolderLinkApplyRequest
): Promise<AiFolderLinkApplyResult> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  if (!request || !Array.isArray(request.items) || request.items.length === 0) {
    throw new Error('请先勾选要写入的链接')
  }
  if (request.items.length > MAX_FOLDER_LINK_EDGES * 2) {
    throw new Error('一次写入的链接过多，请分批处理')
  }

  const byFrom = new Map<string, Array<{ to: string; reason: string }>>()
  for (const item of request.items) {
    if (
      !item ||
      typeof item.from !== 'string' ||
      !item.from ||
      typeof item.to !== 'string' ||
      !item.to ||
      item.from === item.to
    ) {
      continue
    }
    const list = byFrom.get(item.from)
    if (list) list.push({ to: item.to, reason: item.reason ?? '' })
    else byFrom.set(item.from, [{ to: item.to, reason: item.reason ?? '' }])
  }

  const allPaths = (await listMarkdownFiles(root, '')).filter((rel) => !isManagedFile(rel))
  const files: LastBatchFile[] = []
  let applied = 0

  for (const [fromRel, targets] of byFrom) {
    if (isManagedFile(fromRel)) continue
    let before: string
    try {
      before = await readTextFile(resolveInsideVault(root, fromRel))
    } catch {
      continue
    }

    const edits: FolderLinkEdit[] = []
    for (const target of targets) {
      if (isManagedFile(target.to)) continue
      edits.push({
        to: target.to,
        title: baseName(target.to),
        target: linkTargetFor(target.to, allPaths),
        reason: target.reason
      })
    }

    const result = applyFolderLinkEdits(before, edits)
    applied += result.applied.length
    if (result.content === before) continue

    vaultWatcher.markWriting(fromRel)
    await writeTextFileAtomic(resolveInsideVault(root, fromRel), result.content)
    vaultWatcher.noteSelfWrite(fromRel, hashContent(result.content))
    indexUpsert(fromRel, result.content)
    broadcast(IPC.evtIndexUpdated, { paths: [fromRel] })
    files.push({ rel: fromRel, before, after: result.content })
  }

  if (files.length > 0) {
    lastBatch = { dir: typeof request.dir === 'string' ? request.dir : '', at: Date.now(), files }
  }

  return {
    applied,
    skipped: request.items.length - applied,
    files: files.map((file) => file.rel)
  }
}

export async function undoFolderLinks(): Promise<AiFolderLinkUndoResult> {
  if (!lastBatch) return { restored: 0, skipped: 0, files: [] }
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')

  const restored: string[] = []
  let skipped = 0
  for (const file of lastBatch.files) {
    try {
      const current = await readTextFile(resolveInsideVault(root, file.rel))
      if (current !== file.after) {
        skipped++
        continue
      }
      vaultWatcher.markWriting(file.rel)
      await writeTextFileAtomic(resolveInsideVault(root, file.rel), file.before)
      vaultWatcher.noteSelfWrite(file.rel, hashContent(file.before))
      indexUpsert(file.rel, file.before)
      broadcast(IPC.evtIndexUpdated, { paths: [file.rel] })
      restored.push(file.rel)
    } catch {
      skipped++
    }
  }

  lastBatch = null
  return { restored: restored.length, skipped, files: restored }
}
