export interface NoteTemplateFields {
  name: string
  conclusion?: string
  remark?: string
  intro?: string
  tags?: string[]
  source?: string
  date: string
  body?: string
}

const TEMPLATE_HEAD_RE = /^# 【[^】\n]+】/

function singleLine(value: string | undefined): string {
  return (value ?? '').replace(/\r?\n/g, ' ').trim()
}

export function buildNoteTemplate(fields: NoteTemplateFields): string {
  const name = singleLine(fields.name)
  const conclusion = singleLine(fields.conclusion)
  const title = conclusion ? `# 【${name}】${conclusion}` : `# 【${name}】`
  const tags = (fields.tags ?? [])
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter(Boolean)
    .map((tag) => `#${tag}`)

  const lines = [
    title,
    '',
    `备注：${singleLine(fields.remark)}`,
    `介绍：${singleLine(fields.intro)}`,
    `标签：${tags.join(' ')}`,
    `来源：${singleLine(fields.source)} ｜ 记录日期：${singleLine(fields.date)}`,
    '',
    '## 正文',
    `- 核心观点：${conclusion}`,
    '- 关键细节（代码 / 数据 / 步骤）：',
    '- 适用场景：',
    '- 局限与反例：'
  ]

  const body = fields.body?.trim()
  if (body) lines.push('', body)

  lines.push('', '## 关联', '- 相关笔记：[[]]', '', '## 复用记录')
  return `${lines.join('\n')}\n`
}

export function hasNoteTemplateHead(content: string): boolean {
  const first = content
    .replace(/^\uFEFF/, '')
    .split('\n')
    .find((line) => line.trim() !== '')
  if (!first || !TEMPLATE_HEAD_RE.test(first.trim())) return false
  return content.includes('\n备注：') && content.includes('## 正文')
}

export function ensureNoteTemplate(rel: string, content: string, date: string): string {
  if (hasNoteTemplateHead(content)) return content
  const name = rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  return buildNoteTemplate({ name: name || '未命名', date, body: content })
}

export function appendReuseRecord(
  content: string,
  record: { date: string; purpose: string }
): string {
  const normalized = content.replace(/\r\n?/g, '\n')
  const entry = `- ${record.date.trim()} ｜ 用于：${singleLine(record.purpose)}`
  const lines = normalized.split('\n')

  let headingIndex = -1
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (/^##[ \t]+复用记录[ \t]*$/.test(lines[index])) {
      headingIndex = index
      break
    }
  }

  if (headingIndex === -1) {
    const base = normalized.replace(/\s+$/, '')
    return `${base}\n\n## 复用记录\n${entry}\n`
  }

  let sectionEnd = lines.length
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    if (/^##[ \t]+/.test(lines[index])) {
      sectionEnd = index
      break
    }
  }

  let insertAt = sectionEnd
  while (insertAt > headingIndex + 1 && lines[insertAt - 1].trim() === '') insertAt -= 1
  lines.splice(insertAt, 0, entry)

  const result = lines.join('\n')
  return result.endsWith('\n') ? result : `${result}\n`
}
