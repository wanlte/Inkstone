/** 目录入口文案与菜单项：编辑区右键 + 格式工具条下拉共用（纯配置） */
export const TOC_ENTRY_LABELS = {
  drawer: '目录',
  open: '打开目录',
  generate: 'AI 生成目录…'
} as const

export interface TocMenuItem {
  id: 'open' | 'generate'
  label: string
}

export function tocMenuItems(): TocMenuItem[] {
  return [
    { id: 'open', label: TOC_ENTRY_LABELS.open },
    { id: 'generate', label: TOC_ENTRY_LABELS.generate }
  ]
}
