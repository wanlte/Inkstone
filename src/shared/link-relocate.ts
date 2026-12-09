import { normalizeTarget, type ParsedLink } from './wikilink'

/** 文件移动/改名后，[[链接]] 文本应采用的 target */
export function relocatedLinkTarget(originalTarget: string, nextRel: string): string {
  const normalized = normalizeTarget(originalTarget)
  const noExt = nextRel.replace(/\.md$/i, '')
  if (normalized.includes('/')) return noExt
  return noExt.slice(noExt.lastIndexOf('/') + 1)
}

/** 目标变化后，原链接是否还需要改写 */
export function linkWouldBreak(originalTarget: string, nextRel: string): boolean {
  return normalizeTarget(originalTarget) !== relocatedLinkTarget(originalTarget, nextRel)
}

export function rewriteLink(
  link: Pick<ParsedLink, 'target' | 'heading' | 'alias'>,
  nextRel: string
): string {
  const target = relocatedLinkTarget(link.target, nextRel)
  const heading = link.heading ? `#${link.heading}` : ''
  const alias = link.alias ? `|${link.alias}` : ''
  return `[[${target}${heading}${alias}]]`
}

export interface RewriteReferencesResult {
  content: string
  count: number
}

/** 从后往前替换，保持前序链接的偏移有效 */
export function rewriteReferences(
  content: string,
  links: Array<Pick<ParsedLink, 'start' | 'end' | 'target' | 'heading' | 'alias'>>,
  nextRel: string
): RewriteReferencesResult {
  const updates = links
    .filter((link) => linkWouldBreak(link.target, nextRel))
    .sort((a, b) => b.start - a.start)

  let next = content
  for (const link of updates) {
    next = next.slice(0, link.start) + rewriteLink(link, nextRel) + next.slice(link.end)
  }
  return { content: next, count: updates.length }
}
