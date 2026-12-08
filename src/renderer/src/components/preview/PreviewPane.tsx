import { useMemo } from 'react'
import MarkdownIt from 'markdown-it'
import { useDocStore } from '../../stores/docStore'

const md = new MarkdownIt({ html: false, linkify: false, breaks: false })

export function PreviewPane(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const content = useDocStore((s) => s.content)
  const html = useMemo(() => (path ? md.render(content) : ''), [path, content])

  if (!path) {
    return <div className="placeholder">预览区</div>
  }

  return <article className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
}
