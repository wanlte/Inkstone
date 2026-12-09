const INVALID_CHARS = /[\\/:*?"<>|#\[\]\u0000-\u001f]/g

/** 清洗用户输入的文件名主干（不含目录与扩展名） */
export function sanitizeFileStem(input: string, fallback = '未命名笔记'): string {
  const cleaned = input
    .replace(INVALID_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '')
  return (cleaned || fallback).slice(0, 60)
}
