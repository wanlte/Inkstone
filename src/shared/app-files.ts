import { PROGRESS_FILE } from './progress'

export const LOG_FILE = '学习日志.md'
export const MISTAKE_FILE = '错题本.md'

const MANAGED_BASENAMES = new Set([PROGRESS_FILE, LOG_FILE, MISTAKE_FILE])

export function isManagedFile(rel: string): boolean {
  const name = rel.slice(rel.lastIndexOf('/') + 1)
  return MANAGED_BASENAMES.has(name)
}

export function logPath(scopeDir: string): string {
  return scopeDir ? `${scopeDir}/${LOG_FILE}` : LOG_FILE
}

export function mistakePath(scopeDir: string): string {
  return scopeDir ? `${scopeDir}/${MISTAKE_FILE}` : MISTAKE_FILE
}

export function scopeLabel(scopeDir: string): string {
  if (!scopeDir) return '根目录'
  return scopeDir.slice(scopeDir.lastIndexOf('/') + 1) || scopeDir
}
