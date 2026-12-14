import { useEffect, useMemo, useRef } from 'react'
import MarkdownIt from 'markdown-it'
import { previewAnchorBridge } from '../../lib/toc/toc-bridge'
import { installTocSlug } from '../../lib/toc/toc-markdown-it'
import { useDocStore } from '../../stores/docStore'

const md = new MarkdownIt({ html: false, linkify: false, breaks: false })
installTocSlug(md)

export function PreviewPane(): React.JSX.Element {
  const path = useDocStore((s) => s.path)
  const content = useDocStore((s) => s.content)
  const hostRef = useRef<HTMLElement>(null)
  const html = useMemo(() => (path ? md.render(content) : ''), [path, content])

  useEffect(
    () =>
      previewAnchorBridge.register((slug) => {
        const el = hostRef.current?.querySelector(`[id="${CSS.escape(slug)}"]`)
        if (!el) return false
        el.scrollIntoView({ block: 'start' })
        return true
      }),
    []
  )

  if (!path) {
    return <div className="placeholder">预览区</div>
  }

  return <article ref={hostRef} className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
}
