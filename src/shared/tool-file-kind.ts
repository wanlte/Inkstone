/** 工具产物 / 工具输入扩展名白名单；与「用户可编辑白名单」解耦（决策 Q6） */

/** 工具允许写出的扩展名。P0：md 走 createNote，csv/pdf 走 create-binary */
export const TOOL_OUTPUT_EXTS = ['.csv', '.pdf'] as const

/** 工具允许读取的扩展名。P0 只放开 csv；xlsx/图片/epub 均不开（Q6） */
export const TOOL_INPUT_EXTS = ['.csv'] as const

function extOf(rel: string): string {
  const lower = rel.toLowerCase()
  const slash = lower.lastIndexOf('/')
  const name = slash >= 0 ? lower.slice(slash + 1) : lower
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot) : ''
}

export function isToolOutputFile(rel: string): boolean {
  return (TOOL_OUTPUT_EXTS as readonly string[]).includes(extOf(rel))
}

export function isToolInputFile(rel: string): boolean {
  return (TOOL_INPUT_EXTS as readonly string[]).includes(extOf(rel))
}

/** 文件树可见的工具文件（产物 + P0 输入） */
export function isToolFile(rel: string): boolean {
  return isToolOutputFile(rel) || isToolInputFile(rel)
}
