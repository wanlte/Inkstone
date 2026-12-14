/** 按 target.kind 分发跳转；none 置灰不可点 */
import type { DocKind } from '@shared/file-kind'
import type { TocTarget } from '@shared/toc-model'
import { revealLineInEditor } from '../editor-bridge'
import { pdfPageBridge, pptSlideBridge, previewAnchorBridge, wordAnchorBridge } from './toc-bridge'

export function dispatchTocJump(target: TocTarget, kind: DocKind): boolean {
  switch (target.kind) {
    case 'line': {
      const inEditor = revealLineInEditor(target.line)
      const inPreview =
        target.slug && (kind === 'markdown' || kind === 'html')
          ? previewAnchorBridge.goto(target.slug)
          : false
      return inEditor || inPreview
    }
    case 'anchor':
      return wordAnchorBridge.goto(target.slug)
    case 'page':
      return pdfPageBridge.goto(target.page)
    case 'slide':
      return pptSlideBridge.goto(target.index)
    case 'none':
      return false
  }
}

export interface FreshLine {
  title: string
  line: number
  slug?: string
}

/** 本地模式点击前按标题重新解析行号，避免编辑后行号漂移 */
export function recalibrateLineTarget(
  target: TocTarget,
  title: string,
  freshLines: readonly FreshLine[]
): TocTarget {
  if (target.kind !== 'line') return target
  const hit = freshLines.find((l) => l.title === title)
  return hit
    ? { kind: 'line', line: hit.line, slug: hit.slug || target.slug }
    : target
}
