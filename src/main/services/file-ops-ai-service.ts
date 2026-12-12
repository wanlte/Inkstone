import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { shell } from 'electron'
import {
  MAX_FILE_OPS,
  applyAppend,
  inFileOpsScope,
  normalizeFileOpPath,
  parseFileOpsPayload,
  summarizeContentChange
} from '../../shared/ai-file-ops'
import { ensureNoteTemplate } from '../../shared/note-template'
import { isHtmlFile } from '../../shared/file-kind'
import { buildContextQuery, rankContextCandidates, trimHistory } from '../../shared/ai-context'
import { IPC } from '../../shared/ipc'
import type {
  AiChatMessage,
  AiFileOpSuggestion,
  AiFileOpsApplyRequest,
  AiFileOpsApplyResult,
  AiFileOpsMove,
  AiFileOpsPlanRequest,
  AiFileOpsPlanResult,
  AiFileOpsUndoResult,
  AiUsage
} from '../../shared/types'
import { broadcast } from '../lib/broadcast'
import {
  fileMtime,
  hashContent,
  listSupportedFiles,
  readTextFile,
  resolveInsideVault,
  writeTextFileAtomic
} from '../lib/fs-utils'
import { indexRemove, indexUpsert } from './indexer'
import { linkIndex } from './link-index'
import { createNote, relocateFile, relocateImpact } from './file-ops'
import { recordRawUsage } from './usage-service'
import { vaultService } from './vault-service'
import { vaultWatcher } from './watcher'
import { searchIndex } from './search-index'
import type { AiChatConfig } from './ai-service'

const REQUEST_TIMEOUT_MS = 180000
const MAX_TOTAL_PROMPT_CHARS = 80000
const MAX_FULL_FILE_CHARS = 20000
const MAX_LISTED_NOTES = 300
const MAX_EXCERPT_CHARS = 200
const MAX_SEARCH_HITS = 24
const MAX_APPLY_ITEMS = MAX_FILE_OPS * 2

const FILE_OPS_SYSTEM_PROMPT = `你是「本地知识库」应用里的文件操作助手。用户会提出修改知识库的请求，你要判断如何改动文件，并直接给出最终要写入的完整操作。

要求：
1. reply：用简体中文简短回复用户，说明你改了什么或打算改什么；如果用户只是提问、不需要改文件，operations 给空数组，reply 正常回答即可。
2. 一次最多 8 个操作，宁少勿滥；path 与 to 必须从下面给出的文件夹/笔记清单中原样选择，不要编造不存在的路径。
3. 操作类型：
   - create：新建笔记。path 不能已经存在，父文件夹必须在文件夹清单里，content 是整篇正文。
   - update：整篇重写已有笔记。只能用于标注「全文已提供」的笔记，content 必须是完整的新正文，不是片段或省略稿。
   - append：在已有笔记末尾追加。content 只写要追加的部分，应用时会先空一行再接上。
   - move：重命名或移动笔记。path 是原路径，to 是新路径，目标位置不能已有同名笔记；引用它的 [[链接]] 应用会自动更新，你不用处理。
4. 不要删除笔记；应用受管理的文件不会出现在清单里，也不要尝试操作它们。
5. 修改时保留笔记里有价值的内容，除非用户明确要求删减；新建或改写时用 [[笔记路径]] 关联相关笔记，路径同样必须真实存在。
6. .md 笔记的 content 一律使用简体中文 Markdown，写完整、可直接落盘。新建笔记按统一模板书写：
   - 首行 \`# 【笔记名称】一句结论\`（结论没有就只写 \`# 【笔记名称】\`）；
   - 接着是元数据行：\`备注：…\`、\`介绍：…\`、\`标签：#a #b\`、\`来源：… ｜ 记录日期：YYYY-MM-DD\`（没有的字段留空值）；
   - \`## 正文\` 下保留四个条目：\`- 核心观点：\`、\`- 关键细节（代码 / 数据 / 步骤）：\`、\`- 适用场景：\`、\`- 局限与反例：\`；
   - 最后是 \`## 关联\`（\`- 相关笔记：[[路径]]\`）与 \`## 复用记录\`。
   缺模板头的 create 内容应用时会自动补齐；不要给 update 的旧笔记强行套模板。
7. 也可以操作清单中的 .html 页面：create/update 的 content 必须是完整、可直接打开的独立 HTML 文档（内联 CSS 与 JavaScript，尽量不依赖外网资源，不引用本地相对路径的子文件）；.html 不使用笔记模板、不使用 [[链接]]；append 对 .html 仅在用户明确要求时使用。move 不能改变文件类型（.md 与 .html 不能互转）。
8. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"reply":"给用户的简短说明","operations":[{"op":"create|update|append|move","path":"笔记路径","to":"仅 move 使用","content":"仅 create/update/append 使用","reason":"一句话说明为什么这样改"}]}`

type AppliedChange =
  | { kind: 'write'; rel: string; before: string; after: string }
  | { kind: 'create'; rel: string; content: string }
  | { kind: 'move'; from: string; to: string; after: string }

interface LastBatch {
  at: number
  changes: AppliedChange[]
}

let lastBatch: LastBatch | null = null

function baseName(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

function todayString(): string {
  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function lineCount(content: string): number {
  return content.replace(/\s+$/, '').split('\n').length
}

function hasMtime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function mtimeChanged(current: number, base: number): boolean {
  return Math.abs(current - base) > 0.5
}

function extractApiMessage(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } }
    return parsed.error?.message ?? ''
  } catch {
    return ''
  }
}

async function collectDirs(root: string, scopeDir: string): Promise<Set<string>> {
  const dirs = new Set<string>([''])
  const startAbs = scopeDir ? resolveInsideVault(root, scopeDir) : root
  if (scopeDir) dirs.add(scopeDir)

  async function walk(absDir: string, relDir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(absDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const childRel = relDir ? `${relDir}/${entry.name}` : entry.name
      dirs.add(childRel)
      await walk(path.join(absDir, entry.name), childRel)
    }
  }

  await walk(startAbs, scopeDir)
  return dirs
}

function buildNotePrompt(
  candidates: Array<{ rel: string; content: string | null }>,
  fullTextPaths: Set<string>
): { noteLines: string[]; fullText: string } {
  const noteLines: string[] = []
  const fullSections: string[] = []
  let remaining = MAX_TOTAL_PROMPT_CHARS

  for (const candidate of candidates.slice(0, MAX_LISTED_NOTES)) {
    const title = baseName(candidate.rel)
    const kindTag = isHtmlFile(candidate.rel) ? '｜HTML 页面' : ''
    const content = candidate.content
    if (content !== null && content.length <= MAX_FULL_FILE_CHARS && content.length <= remaining) {
      remaining -= content.length
      fullTextPaths.add(candidate.rel)
      noteLines.push(`- ${candidate.rel}｜${title}${kindTag}｜全文已提供`)
      fullSections.push(`=== 笔记：${candidate.rel} ===\n${content}`)
      continue
    }
    if (content !== null && remaining > 0) {
      const excerpt = content.replace(/\s+/g, ' ').trim().slice(0, MAX_EXCERPT_CHARS)
      remaining -= excerpt.length
      noteLines.push(
        `- ${candidate.rel}｜${title}${kindTag}｜仅摘要，可追加或移动，不可整篇改写｜${excerpt || '（空笔记）'}`
      )
      continue
    }
    noteLines.push(`- ${candidate.rel}｜${title}${kindTag}｜未提供内容，可追加或移动，不可整篇改写`)
  }

  return {
    noteLines,
    fullText: fullSections.length > 0 ? fullSections.join('\n\n') : '（无）'
  }
}

async function enrichOperations(
  root: string,
  operations: AiFileOpSuggestion[]
): Promise<AiFileOpSuggestion[]> {
  const enriched: AiFileOpSuggestion[] = []
  for (const op of operations) {
    const next: AiFileOpSuggestion = { ...op }
    try {
      if (op.kind === 'create') {
        next.summary = isHtmlFile(op.path)
          ? `新建 HTML 页面（${lineCount(op.content ?? '')} 行）`
          : `新建笔记（${lineCount(op.content ?? '')} 行）`
      } else if (op.kind === 'update') {
        const abs = resolveInsideVault(root, op.path)
        const before = await readTextFile(abs)
        next.summary = `整篇改写（${summarizeContentChange(before, op.content ?? '')}）`
        next.mtime = await fileMtime(abs)
      } else if (op.kind === 'append') {
        next.summary = `末尾追加（${lineCount(op.content ?? '')} 行）`
        next.mtime = await fileMtime(resolveInsideVault(root, op.path))
      } else if (op.kind === 'move' && op.to) {
        const affected = relocateImpact(op.path, 'move').affected
        next.summary = `移动到 ${op.to}${affected > 0 ? `（自动更新 ${affected} 处引用）` : ''}`
        next.mtime = await fileMtime(resolveInsideVault(root, op.path))
      }
    } catch {
      // 文件在规划后消失时保留基础信息，应用阶段会跳过
    }
    enriched.push(next)
  }
  return enriched
}

export async function planFileOps(
  config: AiChatConfig,
  request: AiFileOpsPlanRequest
): Promise<AiFileOpsPlanResult> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  if (!request || typeof request.scopeDir !== 'string' || !Array.isArray(request.messages)) {
    throw new Error('参数非法')
  }
  const scopeDir = request.scopeDir.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
  const scopeFiles = (await listSupportedFiles(root, scopeDir)).filter((rel) =>
    inFileOpsScope(rel, scopeDir)
  )
  if (scopeFiles.length === 0) throw new Error('当前范围内没有 .md 笔记或 .html 页面，无法执行文件操作')

  const existingPaths = new Set(scopeFiles)
  const dirs = await collectDirs(root, scopeDir)

  const latestUser =
    [...request.messages].reverse().find((message) => message.role === 'user')?.content ?? ''
  const query = buildContextQuery(request.node, latestUser)
  const searchHits = query ? await searchIndex.query(root, query, MAX_SEARCH_HITS) : []
  const neighborPaths = request.node?.notePath
    ? linkIndex
        .neighbors(request.node.notePath, 1)
        .nodes.map((entry) => entry.path)
        .filter((rel) => rel !== request.node?.notePath)
    : []
  const candidates = rankContextCandidates({
    currentPath: request.node?.notePath ?? '',
    scopeDir,
    searchHits: searchHits.map((hit) => ({ path: hit.path, score: hit.score })),
    neighborPaths,
    scopeFiles,
    foreignFiles: []
  }).filter((candidate) => inFileOpsScope(candidate.rel, scopeDir))

  const loaded: Array<{ rel: string; content: string | null }> = []
  for (const candidate of candidates) {
    try {
      const content = await readTextFile(resolveInsideVault(root, candidate.rel))
      loaded.push({ rel: candidate.rel, content })
    } catch {
      loaded.push({ rel: candidate.rel, content: null })
    }
  }

  const fullTextPaths = new Set<string>()
  const { noteLines, fullText } = buildNotePrompt(loaded, fullTextPaths)

  const nodeLine = request.node
    ? `当前学习节点：${request.node.title}${request.node.notePath ? `（笔记：${request.node.notePath}）` : ''}`
    : ''
  const dirList = [...dirs]
    .filter((dir) => dir !== '')
    .map((dir) => `- ${dir}`)
    .join('\n')
  const userContent = [
    `当前范围：${scopeDir || '整个知识库（根目录）'}`,
    nodeLine,
    `文件夹清单（可用于创建或移动的目标）：\n- （根目录）${dirList ? `\n${dirList}` : ''}`,
    `笔记清单（路径｜标题｜内容状态）：\n${noteLines.join('\n')}`,
    `以下是带全文的笔记，整篇改写（update）只允许针对这些笔记：\n${fullText}`
  ]
    .filter((part) => part.length > 0)
    .join('\n\n')

  const history = trimHistory(request.messages).map((message: AiChatMessage) => ({
    role: message.role,
    content: message.content
  }))

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: FILE_OPS_SYSTEM_PROMPT },
        ...history,
        { role: 'user', content: userContent }
      ],
      stream: false,
      temperature: 0.3,
      max_tokens: 8000,
      response_format: { type: 'json_object' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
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
  const usage: AiUsage | null = recordRawUsage('file-ops', config.model, payload.usage)
  const parsed = parseFileOpsPayload(payload.choices?.[0]?.message?.content ?? '', {
    scopeDir,
    existingPaths,
    dirs,
    fullTextPaths
  })

  let reply = parsed.reply
  if (!reply && parsed.operations.length > 0) {
    reply = `已规划 ${parsed.operations.length} 项文件改动，请确认。`
  }
  if (!reply) throw new Error('AI 没有返回可用的回复，请重试')

  const operations = await enrichOperations(root, parsed.operations)
  return {
    reply,
    operations,
    sources: [...fullTextPaths].slice(0, 10),
    rejected: parsed.rejected,
    ...(usage ? { usage } : {})
  }
}

export async function applyFileOps(
  request: AiFileOpsApplyRequest
): Promise<AiFileOpsApplyResult> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')
  if (!request || !Array.isArray(request.items) || request.items.length === 0) {
    throw new Error('请先勾选要写入的改动')
  }

  const items = request.items.slice(0, MAX_APPLY_ITEMS)
  let skipped = request.items.length - items.length
  const changes: AppliedChange[] = []
  const files = new Set<string>()
  const moves: AiFileOpsMove[] = []

  for (const item of items) {
    try {
      if (!item || typeof item !== 'object') {
        skipped++
        continue
      }

      if (item.kind === 'create') {
        const rel = normalizeFileOpPath(item.path)
        const content = typeof item.content === 'string' ? item.content : ''
        if (!rel || !content.trim()) {
          skipped++
          continue
        }
        const created = await createNote(
          root,
          rel,
          isHtmlFile(rel) ? content : ensureNoteTemplate(rel, content, todayString())
        )
        changes.push({ kind: 'create', rel: created.rel, content: created.content })
        files.add(created.rel)
        continue
      }

      if (item.kind === 'update' || item.kind === 'append') {
        const rel = normalizeFileOpPath(item.path)
        const content = typeof item.content === 'string' ? item.content : ''
        if (!rel || !content.trim()) {
          skipped++
          continue
        }
        const abs = resolveInsideVault(root, rel)
        const before = await readTextFile(abs)
        if (hasMtime(item.mtime)) {
          const current = await fileMtime(abs)
          if (mtimeChanged(current, item.mtime)) {
            skipped++
            continue
          }
        }
        const after =
          item.kind === 'update'
            ? `${content.replace(/\s+$/, '')}\n`
            : applyAppend(before, content)
        if (after === before) {
          skipped++
          continue
        }
        vaultWatcher.markWriting(rel)
        await writeTextFileAtomic(abs, after)
        vaultWatcher.noteSelfWrite(rel, hashContent(after))
        indexUpsert(rel, after)
        broadcast(IPC.evtIndexUpdated, { paths: [rel] })
        broadcast(IPC.evtFileChanged, { rel })
        changes.push({ kind: 'write', rel, before, after })
        files.add(rel)
        continue
      }

      if (item.kind === 'move') {
        const from = normalizeFileOpPath(item.path)
        const to = normalizeFileOpPath(item.to)
        if (!from || !to || from === to) {
          skipped++
          continue
        }
        const fromAbs = resolveInsideVault(root, from)
        const info = await stat(fromAbs)
        if (!info.isFile()) {
          skipped++
          continue
        }
        if (hasMtime(item.mtime) && mtimeChanged(info.mtimeMs, item.mtime)) {
          skipped++
          continue
        }
        const result = await relocateFile(root, from, to, true)
        const afterContent = await readTextFile(resolveInsideVault(root, result.rel))
        changes.push({ kind: 'move', from, to: result.rel, after: afterContent })
        files.add(result.rel)
        moves.push({ from, to: result.rel, mtime: result.mtime })
        continue
      }

      skipped++
    } catch {
      skipped++
    }
  }

  if (changes.length > 0) lastBatch = { at: Date.now(), changes }
  return { applied: changes.length, skipped, files: [...files], moves }
}

export async function undoFileOps(): Promise<AiFileOpsUndoResult> {
  const batch = lastBatch
  if (!batch) return { restored: 0, skipped: 0, files: [], moves: [] }
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')

  let skipped = 0
  const restored: string[] = []
  const moves: AiFileOpsMove[] = []

  for (const change of [...batch.changes].reverse()) {
    try {
      if (change.kind === 'write') {
        const abs = resolveInsideVault(root, change.rel)
        const current = await readTextFile(abs)
        if (current !== change.after) {
          skipped++
          continue
        }
        vaultWatcher.markWriting(change.rel)
        await writeTextFileAtomic(abs, change.before)
        vaultWatcher.noteSelfWrite(change.rel, hashContent(change.before))
        indexUpsert(change.rel, change.before)
        broadcast(IPC.evtIndexUpdated, { paths: [change.rel] })
        broadcast(IPC.evtFileChanged, { rel: change.rel })
        restored.push(change.rel)
        continue
      }

      if (change.kind === 'create') {
        const abs = resolveInsideVault(root, change.rel)
        const current = await readTextFile(abs)
        if (current !== change.content) {
          skipped++
          continue
        }
        vaultWatcher.markWriting(change.rel)
        await shell.trashItem(abs)
        indexRemove(change.rel)
        broadcast(IPC.evtIndexUpdated, { paths: [change.rel] })
        broadcast(IPC.evtTreeChanged)
        restored.push(change.rel)
        continue
      }

      const toAbs = resolveInsideVault(root, change.to)
      const current = await readTextFile(toAbs)
      if (current !== change.after) {
        skipped++
        continue
      }
      const result = await relocateFile(root, change.to, change.from, true)
      moves.push({ from: change.to, to: change.from, mtime: result.mtime })
      restored.push(change.to)
    } catch {
      skipped++
    }
  }

  lastBatch = null
  return { restored: restored.length, skipped, files: restored, moves }
}
