export interface TextEdit {
  from: number
  to: number
  insert: string
}

export type BlockFormat =
  | { kind: 'heading'; level: number }
  | { kind: 'quote' }
  | { kind: 'ul' }
  | { kind: 'ol' }
  | { kind: 'task' }

export const TABLE_TEMPLATE = '| 列 1 | 列 2 |\n| --- | --- |\n|  |  |'
export const HORIZONTAL_RULE = '---'

interface BlockMarker {
  kind: BlockFormat['kind']
  level: number
  from: number
  to: number
}

const HEADING_RE = /^(#{1,6})[ \t]+/
const QUOTE_RE = /^>[ \t]?/
const TASK_RE = /^[-*+][ \t]+\[[ xX]\][ \t]+/
const UL_RE = /^[-*+][ \t]+/
const OL_RE = /^\d{1,9}[.)][ \t]+/

function parseMarkers(text: string): BlockMarker[] {
  const markers: BlockMarker[] = []
  let pos = 0
  for (;;) {
    const rest = text.slice(pos)
    let match = HEADING_RE.exec(rest)
    if (match) {
      markers.push({ kind: 'heading', level: match[1].length, from: pos, to: pos + match[0].length })
      pos += match[0].length
      continue
    }
    match = QUOTE_RE.exec(rest)
    if (match) {
      markers.push({ kind: 'quote', level: 0, from: pos, to: pos + match[0].length })
      pos += match[0].length
      continue
    }
    match = TASK_RE.exec(rest)
    if (match) {
      markers.push({ kind: 'task', level: 0, from: pos, to: pos + match[0].length })
      pos += match[0].length
      continue
    }
    match = UL_RE.exec(rest)
    if (match) {
      markers.push({ kind: 'ul', level: 0, from: pos, to: pos + match[0].length })
      pos += match[0].length
      continue
    }
    match = OL_RE.exec(rest)
    if (match) {
      markers.push({ kind: 'ol', level: 0, from: pos, to: pos + match[0].length })
      pos += match[0].length
      continue
    }
    break
  }
  return markers
}

function matches(marker: BlockMarker, target: BlockFormat): boolean {
  if (marker.kind !== target.kind) return false
  if (target.kind === 'heading' && target.level !== 0) return marker.level === target.level
  return true
}

function markerText(target: BlockFormat): string {
  switch (target.kind) {
    case 'heading':
      return `${'#'.repeat(Math.min(Math.max(target.level, 1), 6))} `
    case 'quote':
      return '> '
    case 'ul':
      return '- '
    case 'ol':
      return '1. '
    case 'task':
      return '- [ ] '
  }
}

/** 行内偏移的编辑；应用时由调用方加上行首位置 */
export function setBlockFormat(
  text: string,
  target: BlockFormat,
  mode: 'on' | 'off'
): TextEdit | null {
  const markers = parseMarkers(text)
  const existing = markers.find((marker) => matches(marker, target))
  if (mode === 'off') {
    if (!existing) return null
    return { from: existing.from, to: existing.to, insert: '' }
  }
  if (target.kind === 'heading' && (target.level < 1 || target.level > 6)) return null
  if (existing) return null
  if (target.kind === 'quote') return { from: 0, to: 0, insert: markerText(target) }
  const nonQuote = markers.filter((marker) => marker.kind !== 'quote')
  if (nonQuote.length > 0) {
    const last = nonQuote[nonQuote.length - 1]
    return { from: last.from, to: last.to, insert: markerText(target) }
  }
  const insertAt = markers.length > 0 ? markers[markers.length - 1].to : 0
  return { from: insertAt, to: insertAt, insert: markerText(target) }
}

export function hasBlockFormat(text: string, target: BlockFormat): boolean {
  return parseMarkers(text).some((marker) => matches(marker, target))
}

export interface InlineEditResult {
  edits: TextEdit[]
  from: number
  to: number
}

function wrappedOutside(text: string, from: number, to: number, open: string, close: string): boolean {
  if (from < open.length) return false
  if (text.slice(from - open.length, from) !== open) return false
  if (text.slice(to, to + close.length) !== close) return false
  if (open === '*') {
    if (text.slice(from - open.length - 1, from - open.length) === '*') return false
    if (text.slice(to + close.length, to + close.length + 1) === '*') return false
  }
  return true
}

function wrappedInside(text: string, from: number, to: number, open: string, close: string): boolean {
  if (to - from < open.length + close.length) return false
  if (text.slice(from, from + open.length) !== open) return false
  if (text.slice(to - close.length, to) !== close) return false
  if (open === '*') {
    if (text.slice(from, from + 2) === '**') return false
    if (text.slice(to - 2, to) === '**') return false
  }
  return true
}

export function toggleInlineWrap(
  text: string,
  from: number,
  to: number,
  open: string,
  close: string
): InlineEditResult {
  if (from === to) {
    const isPair =
      text.slice(from - open.length, from) === open &&
      text.slice(from, from + close.length) === close &&
      !(open === '*' &&
        (text.slice(from - open.length - 1, from - open.length) === '*' ||
          text.slice(from + close.length, from + close.length + 1) === '*'))
    if (isPair) {
      return {
        edits: [
          { from: from - open.length, to: from, insert: '' },
          { from, to: from + close.length, insert: '' }
        ],
        from: from - open.length,
        to: from - open.length
      }
    }
    return {
      edits: [{ from, to, insert: open + close }],
      from: from + open.length,
      to: from + open.length
    }
  }
  if (wrappedOutside(text, from, to, open, close)) {
    return {
      edits: [
        { from: from - open.length, to: from, insert: '' },
        { from: to, to: to + close.length, insert: '' }
      ],
      from: from - open.length,
      to: to - open.length
    }
  }
  if (wrappedInside(text, from, to, open, close)) {
    return {
      edits: [
        { from, to: from + open.length, insert: '' },
        { from: to - close.length, to, insert: '' }
      ],
      from,
      to: to - open.length - close.length
    }
  }
  return {
    edits: [
      { from, to: from, insert: open },
      { from: to, to, insert: close }
    ],
    from: from + open.length,
    to: to + open.length
  }
}

export function makeLink(text: string, from: number, to: number): InlineEditResult {
  const label = text.slice(from, to) || '链接'
  const insert = `[${label}]()`
  const cursor = from + label.length + 3
  return { edits: [{ from, to, insert }], from: cursor, to: cursor }
}
