export interface LineRange {
  start: number
  end: number
}

export function shouldReveal(selFrom: number, selTo: number, from: number, to: number): boolean {
  return selFrom <= to && selTo >= from
}

export function headingClass(name: string): string | null {
  const atx = /^ATXHeading([1-6])$/.exec(name)
  if (atx) return `cm-lp-h${atx[1]}`
  const setext = /^SetextHeading([12])$/.exec(name)
  if (setext) return `cm-lp-h${setext[1]}`
  return null
}

export function paragraphBlockRange(lines: readonly string[], index: number): LineRange {
  if (lines.length === 0) return { start: 0, end: 0 }
  const clamped = Math.min(Math.max(index, 0), lines.length - 1)
  if (lines[clamped].trim() === '') return { start: clamped, end: clamped }

  let start = clamped
  while (start > 0 && lines[start - 1].trim() !== '') start -= 1
  let end = clamped
  while (end < lines.length - 1 && lines[end + 1].trim() !== '') end += 1
  return { start, end }
}
