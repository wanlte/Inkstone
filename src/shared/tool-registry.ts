/** §5.5 工具注册表：三个 UI 入口都从这张表渲染，新增工具只加一条声明 */
export type ToolEntry = 'context' | 'viewer'
export type ToolGroup = 'convert' | 'extract' | 'export'

export interface ToolSpec {
  id: ToolId
  name: string
  /** 适用扩展名（小写，含点） */
  extensions: readonly string[]
  /** 出现的入口 */
  entry: readonly ToolEntry[]
  group: ToolGroup
  destructive: boolean
  needsAi: boolean
  /** 预估耗时档，供 UI 决定用轻提示还是任务中心 */
  duration: 'instant' | 'busy' | 'task'
  hint: string
}

export type ToolId =
  | 'word-to-note'
  | 'ppt-to-note'
  | 'pdf-to-note'
  | 'doc-summary'
  | 'pdf-split'
  | 'pdf-add-page-numbers'
  | 'csv-to-md'
  | 'md-to-csv'

export const TOOL_REGISTRY: readonly ToolSpec[] = [
  {
    id: 'word-to-note',
    name: '抽取正文为笔记',
    extensions: ['.docx'],
    entry: ['context', 'viewer'],
    group: 'extract',
    destructive: false,
    needsAi: false,
    duration: 'busy',
    hint: '经 mammoth 简化，图表 / SmartArt 会丢失'
  },
  {
    id: 'ppt-to-note',
    name: '抽取大纲为笔记',
    extensions: ['.pptx'],
    entry: ['context', 'viewer'],
    group: 'extract',
    destructive: false,
    needsAi: false,
    duration: 'busy',
    hint: '只取文字，图片 / 图表 / 动画不进笔记'
  },
  {
    id: 'pdf-to-note',
    name: '抽取正文为笔记（启发式）',
    extensions: ['.pdf'],
    entry: ['context'],
    group: 'extract',
    destructive: false,
    needsAi: false,
    duration: 'busy',
    hint: '启发式还原：标题层级 / 表格 / 多栏可能失真；扫描件无文本层'
  },
  {
    id: 'doc-summary',
    name: 'AI 摘要笔记',
    extensions: ['.pdf', '.docx', '.pptx'],
    entry: ['context'],
    group: 'extract',
    destructive: false,
    needsAi: true,
    duration: 'task',
    hint: '调用 DeepSeek，长文档分段多次调用并累计额度'
  },
  {
    id: 'pdf-split',
    name: '按页码范围拆分',
    extensions: ['.pdf'],
    entry: ['context', 'viewer'],
    group: 'convert',
    destructive: true,
    needsAi: false,
    duration: 'task',
    hint: '生成多个新 PDF，原文件保留'
  },
  {
    id: 'pdf-add-page-numbers',
    name: '添加页码',
    extensions: ['.pdf'],
    entry: ['context', 'viewer'],
    group: 'convert',
    destructive: true,
    needsAi: false,
    duration: 'busy',
    hint: '生成新 PDF，原文件保留；中文字体缺失时会提示'
  },
  {
    id: 'csv-to-md',
    name: '转为 Markdown 表格',
    extensions: ['.csv'],
    entry: ['context'],
    group: 'convert',
    destructive: false,
    needsAi: false,
    duration: 'instant',
    hint: '支持 UTF-8 / GBK 与 RFC 4180 引号规则'
  },
  {
    id: 'md-to-csv',
    name: '转为 CSV 表格',
    extensions: ['.md'],
    entry: ['context'],
    group: 'convert',
    destructive: false,
    needsAi: false,
    duration: 'instant',
    hint: '取笔记中第一张 Markdown 表格'
  }
]

export function getTool(id: ToolId): ToolSpec | undefined {
  return TOOL_REGISTRY.find((tool) => tool.id === id)
}

function matches(tool: ToolSpec, rel: string): boolean {
  const lower = rel.toLowerCase()
  return tool.extensions.some((ext) => lower.endsWith(ext))
}

export function toolsForFile(rel: string): ToolSpec[] {
  return TOOL_REGISTRY.filter((tool) => matches(tool, rel))
}

export function toolsForEntry(entry: ToolEntry): ToolSpec[] {
  return TOOL_REGISTRY.filter((tool) => tool.entry.includes(entry))
}

export const TOOL_GROUP_LABELS: Record<ToolGroup, string> = {
  convert: '转换',
  extract: '抽取',
  export: '导出'
}
