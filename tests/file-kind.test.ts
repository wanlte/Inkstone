import { expect, it } from 'vitest'
import {
  docKindOf,
  isDocumentFile,
  isEditableFile,
  isHtmlFile,
  isLegacyOfficeFile,
  isMarkdownFile,
  isPptFile,
  isPdfFile,
  isReadOnlyDoc,
  isSupportedFile,
  isViewableFile,
  isWordFile
} from '../src/shared/file-kind'

it('识别可编辑文本与只读文档', () => {
  expect(isMarkdownFile('笔记/a.md')).toBe(true)
  expect(isHtmlFile('页面.HTML')).toBe(true)
  expect(isEditableFile('a.md')).toBe(true)
  expect(isEditableFile('a.html')).toBe(true)

  expect(isPdfFile('a.pdf')).toBe(true)
  expect(isWordFile('a.docx')).toBe(true)
  expect(isPptFile('a.pptx')).toBe(true)
  expect(isDocumentFile('a.pdf')).toBe(true)
  expect(isDocumentFile('a.docx')).toBe(true)
  expect(isDocumentFile('a.pptx')).toBe(true)
})

it('可编辑判断不把二进制文档纳入', () => {
  expect(isEditableFile('a.pdf')).toBe(false)
  expect(isEditableFile('a.docx')).toBe(false)
  expect(isEditableFile('a.pptx')).toBe(false)
  expect(isSupportedFile('a.pdf')).toBe(false)
  expect(isViewableFile('a.pdf')).toBe(true)
  expect(isViewableFile('a.docx')).toBe(true)
  expect(isViewableFile('a.pptx')).toBe(true)
  expect(isViewableFile('a.txt')).toBe(false)
})

it('老式 Office 格式单独识别但不视为可预览', () => {
  expect(isLegacyOfficeFile('a.doc')).toBe(true)
  expect(isLegacyOfficeFile('a.ppt')).toBe(true)
  expect(isLegacyOfficeFile('a.xlsx')).toBe(false)
  expect(isViewableFile('a.doc')).toBe(false)
})

it('文档类型分发表正确', () => {
  expect(docKindOf('a.md')).toBe('markdown')
  expect(docKindOf('a.html')).toBe('html')
  expect(docKindOf('a.pdf')).toBe('pdf')
  expect(docKindOf('a.docx')).toBe('word')
  expect(docKindOf('a.pptx')).toBe('ppt')
  expect(isReadOnlyDoc('pdf')).toBe(true)
  expect(isReadOnlyDoc('word')).toBe(true)
  expect(isReadOnlyDoc('ppt')).toBe(true)
  expect(isReadOnlyDoc('markdown')).toBe(false)
  expect(isReadOnlyDoc('html')).toBe(false)
})
