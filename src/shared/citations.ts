import type { AiCitationSummary } from './types'
import { extractLinks, normalizeTarget } from './wikilink'

export interface CitationDetail {
  summary: AiCitationSummary
  citedPaths: string[]
  uncitedPaths: string[]
}

function aliasesOf(rel: string): string[] {
  const normalized = normalizeTarget(rel)
  if (!normalized) return []
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  return base && base !== normalized ? [normalized, base] : [normalized]
}

/** 统计回答正文引用了哪些固定来源；按来源去重，不把上下文检索结果算作引用。 */
export function summarizeCitations(
  content: string,
  sourcePaths: string[]
): CitationDetail {
  const sources = [...new Set(sourcePaths.map((rel) => rel.trim()).filter(Boolean))]
  const linkedTargets = new Set(
    extractLinks(content).map((link) => normalizeTarget(link.target)).filter(Boolean)
  )

  const citedPaths: string[] = []
  const uncitedPaths: string[] = []
  for (const rel of sources) {
    const aliases = aliasesOf(rel)
    if (aliases.some((alias) => linkedTargets.has(alias))) citedPaths.push(rel)
    else uncitedPaths.push(rel)
  }

  return {
    summary: {
      cited: citedPaths.length,
      total: sources.length,
      uncited: uncitedPaths.length
    },
    citedPaths,
    uncitedPaths
  }
}
