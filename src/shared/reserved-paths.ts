export const RESERVED_DIRS = ['.kb', '.archive', 'plugins'] as const

export function hasReservedSegment(rel: string): boolean {
  const segments = rel
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim().toLowerCase())
    .filter(Boolean)
  return segments.some((segment) => (RESERVED_DIRS as readonly string[]).includes(segment))
}

export function isReservedRel(rel: string): boolean {
  return hasReservedSegment(rel)
}
