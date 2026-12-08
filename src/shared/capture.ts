export function sanitizeNoteTitle(text: string): string {
  const firstLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? ''
  const cleaned = firstLine
    .replace(/[\\/:*?"<>|#\[\]^]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '')
  return (cleaned || '未命名摘录').slice(0, 40)
}

export function captureRel(dir: string, title: string): string {
  return dir ? `${dir}/${title}.md` : `${title}.md`
}

export function buildCaptureNote(
  title: string,
  text: string,
  time: string,
  source = '剪贴板'
): string {
  return `# ${title}\n\n> 摘录时间：${time} ｜ 来源：${source}\n\n${text.trim()}\n`
}
