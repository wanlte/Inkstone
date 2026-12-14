/** 预览/Word 标题注入：与 toc-model.slugify 同源，保证目录锚点跳得准 */
import type { MarkdownIt } from 'markdown-it'
import { slugify } from '@shared/toc-model'
import { stripTags } from '@shared/toc-parse'

export function installTocSlug(md: MarkdownIt): void {
  const defaultRender = md.renderer.rules.heading_open
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const inline = tokens[idx + 1]
    if (inline && inline.type === 'inline') tokens[idx].attrSet('id', slugify(inline.content))
    return defaultRender
      ? defaultRender(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options)
  }
}

/** 给 h1-h6 注入同源 id（Word iframe 用），已有 id 不覆盖 */
export function injectHeadingIds(html: string): string {
  return html.replace(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/gi, (full, level, attrs, inner) => {
    const title = stripTags(inner)
    if (/id\s*=/.test(attrs)) return full
    return `<h${level}${attrs} id="${slugify(title)}">${inner}</h${level}>`
  })
}
