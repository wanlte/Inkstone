import { readFileSync } from 'node:fs'

/**
 * 解析 .env 文本：支持 # 注释、export 前缀、单双引号包裹以及行尾注释。
 * 只覆盖本项目需要的简单键值格式，不引入 dotenv 依赖。
 */
export function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '')
    if (!key) continue
    values[key] = normalizeValue(line.slice(eq + 1))
  }
  return values
}

function normalizeValue(raw: string): string {
  const value = raw.trim()
  const quote = value[0]
  if (value.length >= 2 && (quote === '"' || quote === "'")) {
    const end = value.indexOf(quote, 1)
    if (end > 0) return value.slice(1, end)
  }
  const commentAt = value.search(/\s#/)
  return (commentAt === -1 ? value : value.slice(0, commentAt)).trim()
}

/** 读取 .env 文件，文件不存在或不可读时返回空对象 */
export function readEnvFile(file: string): Record<string, string> {
  try {
    return parseEnvFile(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}
