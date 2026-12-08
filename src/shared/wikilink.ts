export interface ParsedLink {
  raw: string
  target: string
  heading?: string
  alias?: string
  start: number
  end: number
  line: number
  context: string
}

const FENCED_CODE_RE = /^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[^\n]*$/gm
const INLINE_CODE_RE = /`[^`\n]*`/g
const WIKILINK_RE = /(?<!\\)\[\[([^\[\]\n]+?)\]\]/g

function maskCode(text: string): string {
  const fenced = text.replace(FENCED_CODE_RE, (match) => match.replace(/[^\n]/g, ' '))
  return fenced.replace(INLINE_CODE_RE, (match) => ' '.repeat(match.length))
}

export function maskCodeRegions(text: string): string {
  return maskCode(text)
}

function lineStartsOf(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1)
  }
  return starts
}

function lineIndexAt(starts: number[], pos: number): number {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= pos) lo = mid
    else hi = mid - 1
  }
  return lo
}

export function extractLinks(text: string): ParsedLink[] {
  const masked = maskCode(text)
  const starts = lineStartsOf(text)
  const links: ParsedLink[] = []

  for (const match of masked.matchAll(WIKILINK_RE)) {
    const inner = match[1]
    let body = inner
    let alias: string | undefined
    let heading: string | undefined

    const pipeAt = body.indexOf('|')
    if (pipeAt >= 0) {
      const aliasText = body.slice(pipeAt + 1).trim()
      if (aliasText) alias = aliasText
      body = body.slice(0, pipeAt)
    }

    const hashAt = body.indexOf('#')
    if (hashAt >= 0) {
      const headingText = body.slice(hashAt + 1).trim()
      if (headingText) heading = headingText
      body = body.slice(0, hashAt)
    }

    const target = body.trim()
    if (!target) continue

    const start = match.index ?? 0
    const lineIndex = lineIndexAt(starts, start)
    const lineEnd = lineIndex + 1 < starts.length ? starts[lineIndex + 1] - 1 : text.length
    const context = text.slice(starts[lineIndex], lineEnd).trim().slice(0, 200)

    links.push({
      raw: match[0],
      target,
      heading,
      alias,
      start,
      end: start + match[0].length,
      line: lineIndex + 1,
      context
    })
  }

  return links
}

export function normalizeTarget(target: string): string {
  return target.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.md$/i, '')
}

export function linkAtOffsetInLine(lineText: string, offset: number): ParsedLink | null {
  if (offset < 0 || offset > lineText.length) return null
  for (const link of extractLinks(lineText)) {
    if (offset >= link.start && offset < link.end) return link
  }
  return null
}

/**
 * 多个同名候选时的确定性裁决：大小写精确 > 同目录 > 层级浅 > 字母序。
 * candidates 为 vault 相对路径（可含 .md），target 为归一化后的链接目标。
 */
export function pickBestCandidate(candidates: string[], sourceRel: string, target: string): string {
  const sourceDir = sourceRel.includes('/') ? sourceRel.slice(0, sourceRel.lastIndexOf('/')) : ''

  const rank = (candidate: string): [number, number, number] => {
    const noExt = candidate.replace(/\.md$/i, '')
    const base = noExt.slice(noExt.lastIndexOf('/') + 1)
    const dir = noExt.includes('/') ? noExt.slice(0, noExt.lastIndexOf('/')) : ''
    const exact = (target.includes('/') ? noExt : base) === target ? 0 : 1
    const sameDir = dir === sourceDir ? 0 : 1
    const depth = noExt.split('/').length
    return [exact, sameDir, depth]
  }

  return [...candidates].sort((a, b) => {
    const ra = rank(a)
    const rb = rank(b)
    for (let i = 0; i < 3; i++) {
      if (ra[i] !== rb[i]) return ra[i] - rb[i]
    }
    return a.localeCompare(b, 'zh-Hans-CN')
  })[0]
}
