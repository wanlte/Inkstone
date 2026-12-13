/** 知识库支持的文件类型判断，主进程与渲染进程共用 */
import { isToolFile } from './tool-file-kind'

export function isMarkdownFile(rel: string): boolean {
  return rel.toLowerCase().endsWith('.md')
}

export function isHtmlFile(rel: string): boolean {
  const lower = rel.toLowerCase()
  return lower.endsWith('.html') || lower.endsWith('.htm')
}

/** 可在应用内编辑并保存的文件：.md 笔记 + .html/.htm 页面 */
export function isEditableFile(rel: string): boolean {
  return isMarkdownFile(rel) || isHtmlFile(rel)
}

/** 仅用于兼容旧调用点：语义等同 isEditableFile */
export function isSupportedFile(rel: string): boolean {
  return isEditableFile(rel)
}

export function isPdfFile(rel: string): boolean {
  return rel.toLowerCase().endsWith('.pdf')
}

export function isWordFile(rel: string): boolean {
  return rel.toLowerCase().endsWith('.docx')
}

export function isPptFile(rel: string): boolean {
  return rel.toLowerCase().endsWith('.pptx')
}

/** 老式二进制格式：可识别但无法在应用内预览，用于给出友好提示 */
export function isLegacyOfficeFile(rel: string): boolean {
  const lower = rel.toLowerCase()
  return lower.endsWith('.doc') || lower.endsWith('.ppt') || lower.endsWith('.xls')
}

/** 只读文档：PDF / Word(.docx) / PPT(.pptx) */
export function isDocumentFile(rel: string): boolean {
  return isPdfFile(rel) || isWordFile(rel) || isPptFile(rel)
}

/** 文件树可见的全部文件类型 */
export function isViewableFile(rel: string): boolean {
  return isEditableFile(rel) || isDocumentFile(rel) || isToolFile(rel)
}

export type DocKind = 'markdown' | 'html' | 'pdf' | 'word' | 'ppt'

export function docKindOf(rel: string): DocKind {
  if (isPdfFile(rel)) return 'pdf'
  if (isWordFile(rel)) return 'word'
  if (isPptFile(rel)) return 'ppt'
  if (isHtmlFile(rel)) return 'html'
  return 'markdown'
}

export function isReadOnlyDoc(kind: DocKind): boolean {
  return kind === 'pdf' || kind === 'word' || kind === 'ppt'
}
