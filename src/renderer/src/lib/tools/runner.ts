/** 工具分发器：注册表 id → 实现函数；UI 只调用 runTool */
import type { ToolId } from '@shared/tool-registry'
import { getTool } from '@shared/tool-registry'
import { api } from '../../api'

/** DRY：所有执行器共用「库内已存在路径」集合，供 nextFreeRel 去重（Q2） */
export async function collectTaken(): Promise<Set<string>> {
  const nodes = await api.vault.tree()
  const walk = (node: { type: string; path: string; children?: unknown[] }): string[] =>
    node.type === 'file' ? [node.path] : (node.children ?? []).flatMap((child) => walk(child as typeof node))
  return new Set(nodes.flatMap((node) => walk(node)).map((path) => path.toLowerCase()))
}

export interface ToolRunOptions {
  pageRanges?: string
  start?: number
  skipFirst?: boolean
  position?: 'bottom-center' | 'bottom-right'
  fontSize?: number
  useAi?: boolean
}

export type ToolHandler = (rel: string, options: ToolRunOptions) => Promise<string[]>

const handlers = new Map<ToolId, ToolHandler>()

export function registerHandler(id: ToolId, handler: ToolHandler): void {
  handlers.set(id, handler)
}

export async function runTool(
  id: ToolId,
  rel: string,
  options: ToolRunOptions
): Promise<string[]> {
  const handler = handlers.get(id)
  if (!handler) {
    const tool = getTool(id)
    throw new Error(`工具「${tool?.name ?? id}」尚未实现`)
  }
  return handler(rel, options)
}
