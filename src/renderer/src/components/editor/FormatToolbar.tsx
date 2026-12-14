import { useState } from 'react'
import { openTocAndGenerate, openTocDrawer } from '../../lib/toc/toc-actions'
import { tocMenuItems } from '../../lib/toc/toc-entry'
import { runEditorAction } from '../../lib/editor-bridge'
import type { FormatAction } from './format-commands'

interface ToolbarButton {
  action: FormatAction
  label: string
  title: string
  className?: string
}

const GROUPS: ToolbarButton[][] = [
  [
    { action: 'h1', label: 'H1', title: '一级标题（Ctrl+1）' },
    { action: 'h2', label: 'H2', title: '二级标题（Ctrl+2）' },
    { action: 'h3', label: 'H3', title: '三级标题（Ctrl+3）' }
  ],
  [
    { action: 'bold', label: 'B', title: '加粗（Ctrl+B）', className: 'fmt-bold' },
    { action: 'italic', label: 'I', title: '斜体（Ctrl+I）', className: 'fmt-italic' },
    { action: 'strike', label: 'S', title: '删除线', className: 'fmt-strike' },
    { action: 'code', label: '代码', title: '行内代码', className: 'fmt-code' },
    { action: 'link', label: '链接', title: '插入链接' }
  ],
  [
    { action: 'quote', label: '引用', title: '引用段落' },
    { action: 'ul', label: '列表', title: '无序列表' },
    { action: 'ol', label: '1. 列表', title: '有序列表' },
    { action: 'task', label: '任务', title: '任务列表' }
  ],
  [
    { action: 'table', label: '表格', title: '插入表格' },
    { action: 'hr', label: '分割线', title: '插入分割线' }
  ]
]

export function FormatToolbar(): React.JSX.Element {
  const [tocOpen, setTocOpen] = useState(false)

  return (
    <div className="format-toolbar" role="toolbar" aria-label="格式工具栏">
      {GROUPS.map((group, index) => (
        <div className="format-group" key={index}>
          {group.map((button) => (
            <button
              key={button.action}
              className={`format-btn ${button.className ?? ''}`}
              title={button.title}
              aria-label={button.title}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => runEditorAction(button.action)}
            >
              {button.label}
            </button>
          ))}
        </div>
      ))}
      <div className="format-group format-toc-group">
        <button
          className="format-btn format-toc-btn"
          title="目录"
          aria-label="目录"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setTocOpen((open) => !open)}
        >
          目录 ▾
        </button>
        {tocOpen && (
          <div className="editor-toc-menu" role="menu">
            {tocMenuItems().map((item) => (
              <button
                key={item.id}
                role="menuitem"
                onClick={() => {
                  setTocOpen(false)
                  if (item.id === 'open') openTocDrawer()
                  else openTocAndGenerate()
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
