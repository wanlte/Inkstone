import path from 'node:path'
import MiniSearch from 'minisearch'
import type { SearchHit } from '../../shared/types'
import { readTextFile } from '../lib/fs-utils'

interface SearchDoc {
  id: string
  title: string
  body: string
}

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })

export function tokenize(text: string): string[] {
  const tokens: string[] = []
  for (const part of segmenter.segment(text.toLowerCase())) {
    if (part.isWordLike) tokens.push(part.segment)
  }
  return tokens
}

function titleOf(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

function truncate(text: string, max = 140): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}

function makeSnippet(content: string, terms: string[]): { snippet: string; line: number; term?: string } {
  const lower = content.toLowerCase()
  let bestIndex = -1
  let bestTerm: string | undefined
  for (const term of terms) {
    const index = lower.indexOf(term)
    if (index >= 0 && (bestIndex === -1 || index < bestIndex)) {
      bestIndex = index
      bestTerm = term
    }
  }

  if (bestIndex === -1) {
    const firstLine = content.split('\n').find((line) => line.trim().length > 0) ?? ''
    return { snippet: truncate(firstLine.trim()), line: 1 }
  }

  const line = content.slice(0, bestIndex).split('\n').length
  const lineStart = content.lastIndexOf('\n', bestIndex) + 1
  const nextBreak = content.indexOf('\n', bestIndex)
  const lineText = content.slice(lineStart, nextBreak === -1 ? content.length : nextBreak).trim()
  return { snippet: truncate(lineText), line, term: bestTerm }
}

export class SearchIndex {
  private index = new MiniSearch<SearchDoc>({ fields: ['title', 'body'], tokenize })
  private ids = new Set<string>()

  reset(): void {
    this.index = new MiniSearch<SearchDoc>({ fields: ['title', 'body'], tokenize })
    this.ids.clear()
  }

  upsert(rel: string, content: string): void {
    const doc: SearchDoc = { id: rel, title: titleOf(rel), body: content }
    if (this.ids.has(rel)) {
      this.index.replace(doc)
    } else {
      this.index.add(doc)
      this.ids.add(rel)
    }
  }

  remove(rel: string): void {
    if (!this.ids.has(rel)) return
    this.index.discard(rel)
    this.ids.delete(rel)
  }

  async query(root: string, query: string, limit = 12): Promise<SearchHit[]> {
    const trimmed = query.trim()
    const terms = [...new Set(tokenize(trimmed))]
    if (!trimmed || terms.length === 0) return []

    let results
    try {
      results = this.index.search(trimmed, { prefix: true, boost: { title: 2 } })
    } catch {
      return []
    }

    return Promise.all(
      results.slice(0, limit).map(async (result) => {
        const id = String(result.id)
        let snippet = ''
        let line = 1
        let term: string | undefined
        try {
          const content = await readTextFile(path.join(root, id))
          const found = makeSnippet(content, terms)
          snippet = found.snippet
          line = found.line
          term = found.term
        } catch {
          // 文件在查询与读取之间消失时降级为无摘要
        }
        return { path: id, title: titleOf(id), score: result.score, snippet, line, term }
      })
    )
  }
}

export const searchIndex = new SearchIndex()
