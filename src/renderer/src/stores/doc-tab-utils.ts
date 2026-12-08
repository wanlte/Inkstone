export function nextTabAfterClose(paths: string[], closing: string): string | null {
  const rest = paths.filter((path) => path !== closing)
  if (rest.length === 0) return null
  const index = paths.indexOf(closing)
  if (index < 0) return rest[0]
  return rest[Math.max(0, index - 1)]
}
