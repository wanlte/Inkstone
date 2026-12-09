import { extractLinks, normalizeTarget } from './wikilink'

export const MAX_SYNTHESIS_NOTES = 8
export const MAX_SYNTHESIS_CHARS = 20000

export interface SynthesisAnnotation {
  content: string
  citedSources: string[]
  uncitedParagraphs: number
}

function aliasesOf(rel: string): Set<string> {
  const normalized = normalizeTarget(rel)
  const aliases = new Set<string>()
  if (!normalized) return aliases
  aliases.add(normalized)
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  if (base) aliases.add(base)
  return aliases
}

function sourceForTarget(target: string, sources: string[]): string | null {
  const normalized = normalizeTarget(target)
  if (!normalized) return null
  for (const source of sources) {
    if (aliasesOf(source).has(normalized)) return source
  }
  return null
}

function isSkippableBlock(firstLine: string): boolean {
  return (
    firstLine.startsWith('#') ||
    firstLine.startsWith('```') ||
    firstLine.startsWith('~~~') ||
    firstLine.startsWith('|') ||
    firstLine === '---'
  )
}

/**
 * 给没有有效来源链接的段落补「（未引用）」；标题、代码块、表格不参与。
 * 返回的 citedSources 只包含本次选中笔记中被真实引用的路径。
 */
export function annotateSynthesis(content: string, sourcePaths: string[]): SynthesisAnnotation {
  const sources = [...new Set(sourcePaths.map((rel) => rel.trim()).filter(Boolean))]
  const cited = new Set<string>()
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const output: string[] = []
  let block: string[] = []
  let inFence = false
  let uncitedParagraphs = 0

  const flush = (): void => {
    if (block.length === 0) return
    const firstLine = block.find((line) => line.trim())?.trim() ?? ''
    const links = extractLinks(block.join('\n'))
    let hasValidCitation = false
    for (const link of links) {
      const source = sourceForTarget(link.target, sources)
      if (source) {
        cited.add(source)
        hasValidCitation = true
      }
    }

    if (firstLine && !isSkippableBlock(firstLine) && !hasValidCitation) {
      uncitedParagraphs += 1
      const lastIndex = [...block].reverse().findIndex((line) => line.trim())
      if (lastIndex >= 0) {
        const index = block.length - 1 - lastIndex
        if (!/（未引用）\s*$/.test(block[index].trimEnd())) {
          block[index] = `${block[index].trimEnd()}（未引用）`
        }
      }
    }

    output.push(...block)
    block = []
  }

  for (const line of lines) {
    const isFence = /^\s*(```|~~~)/.test(line)
    if (!inFence && line.trim() === '') {
      flush()
      output.push('')
    } else {
      block.push(line)
    }
    if (isFence) inFence = !inFence
  }
  flush()

  return {
    content: output.join('\n'),
    citedSources: sources.filter((source) => cited.has(source)),
    uncitedParagraphs
  }
}
