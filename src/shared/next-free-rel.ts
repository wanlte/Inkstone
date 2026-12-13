/** Q2：全项目唯一的产物命名函数，永不静默覆盖 */

export function parentDirOf(rel: string): string {
  const normalized = rel.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')
  const i = normalized.lastIndexOf('/')
  return i < 0 ? '' : normalized.slice(0, i)
}

export function basenameOf(rel: string): string {
  const normalized = rel.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  const i = normalized.lastIndexOf('/')
  const base = i < 0 ? normalized : normalized.slice(i + 1)
  return splitExt(base).stem
}

export function splitExt(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.')
  return dot > 0
    ? { stem: name.slice(0, dot), ext: name.slice(dot).toLowerCase() }
    : { stem: name, ext: '' }
}

/** taken 收全部已存在相对路径；大小写不敏感；dir 可为空表示库根 */
export function nextFreeRel(
  taken: ReadonlySet<string>,
  dir: string,
  stem: string,
  ext: string
): string {
  const lowerTaken = new Set(Array.from(taken, (p) => p.toLowerCase()))
  const join = (name: string): string => (dir ? `${dir}/${name}` : name)
  const isTaken = (name: string): boolean =>
    lowerTaken.has(name.toLowerCase()) || lowerTaken.has(join(name).toLowerCase())
  const first = `${stem}${ext}`
  if (!isTaken(first)) return join(first)
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}-${n}${ext}`
    if (!isTaken(candidate)) return join(candidate)
  }
}
