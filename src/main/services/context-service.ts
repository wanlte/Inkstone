import path from 'node:path'
import {
  assembleContextNotes,
  buildContextQuery,
  rankContextCandidates
} from '../../shared/ai-context'
import { buildProgressDigest, parseProgress, PROGRESS_FILE } from '../../shared/progress'
import type { AiCoachNode } from '../../shared/types'
import { listMarkdownFiles, readTextFile } from '../lib/fs-utils'
import { linkIndex } from './link-index'
import { searchIndex } from './search-index'
import { vaultService } from './vault-service'

const MAX_CONTEXT_CHARS = 30000
const MAX_FILE_CHARS = 3000
const MAX_SEARCH_HITS = 24

export async function collectChatContext(
  scopeDir: string,
  node: AiCoachNode | null,
  latestUserMessage: string,
  pinnedPaths: string[] = []
): Promise<Array<{ rel: string; content: string }>> {
  const root = vaultService.currentRoot
  if (!root) throw new Error('尚未打开知识库文件夹')

  const query = buildContextQuery(node, latestUserMessage)
  const searchHits = query ? await searchIndex.query(root, query, MAX_SEARCH_HITS) : []
  const neighborPaths = node?.notePath
    ? linkIndex
        .neighbors(node.notePath, 1)
        .nodes.map((entry) => entry.path)
        .filter((rel) => rel !== node.notePath)
    : []
  const scopeFiles = await listMarkdownFiles(root, scopeDir)

  const candidates = rankContextCandidates({
    currentPath: node?.notePath ?? '',
    scopeDir,
    searchHits: searchHits.map((hit) => ({ path: hit.path, score: hit.score })),
    neighborPaths,
    scopeFiles,
    foreignFiles: [],
    pinnedPaths
  })

  return assembleContextNotes(
    candidates,
    async (rel) => {
      try {
        return await readTextFile(path.join(root, rel))
      } catch {
        return null
      }
    },
    MAX_CONTEXT_CHARS,
    MAX_FILE_CHARS
  )
}

export async function readProgressDigest(): Promise<string> {
  const root = vaultService.currentRoot
  if (!root) return ''
  try {
    const text = await readTextFile(path.join(root, PROGRESS_FILE))
    return buildProgressDigest(parseProgress(text))
  } catch {
    return ''
  }
}
