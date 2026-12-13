/** C1：页码范围解析。输入 1-based，输出 0-based 分组 */
export function parsePageGroups(input: string, totalPages: number): number[][] {
  const text = input.trim()
  if (!text) throw new Error('请输入页码范围，例如 1-3, 5, 8-10')
  const groups: number[][] = []
  for (const token of text.split(/[,，]/)) {
    const part = token.trim()
    if (!part) continue
    const match = /^(\d+)\s*(?:[-~–]\s*(\d+))?$/.exec(part)
    if (!match) throw new Error(`页码「${part}」格式不对，请用 1-3, 5 这样的写法`)
    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : start
    if (start < 1 || end < start) throw new Error(`页码「${part}」无效`)
    if (end > totalPages) throw new Error(`第 ${end} 页超出文档范围（共 ${totalPages} 页）`)
    const group: number[] = []
    for (let page = start; page <= end; page += 1) group.push(page - 1)
    groups.push(group)
  }
  if (groups.length === 0) throw new Error('没有解析出有效的页码范围')
  return groups
}
