import { api } from '../api'
import { useDocStore } from '../stores/docStore'
import { useVaultStore } from '../stores/vaultStore'
import { refreshTitles } from './titles'

export interface ManagedWriteResult {
  ok: boolean
  error?: string
}

export async function writeManagedFile(
  rel: string,
  marker: string,
  build: (existing: string | null) => string
): Promise<ManagedWriteResult> {
  if (useDocStore.getState().isDirtyPath(rel)) {
    return { ok: false, error: `「${rel}」正在编辑中，请先保存或关闭后再试` }
  }

  let existing: string | null = null
  let baseMtime: number | null = null
  try {
    const data = await api.file.read(rel)
    if (data.content.trim() && !data.content.trimStart().startsWith(marker)) {
      return { ok: false, error: `「${rel}」已被修改为非本应用格式，已停止写入` }
    }
    existing = data.content
    baseMtime = data.mtime
  } catch {
    existing = null
    baseMtime = null
  }

  let content: string
  try {
    content = build(existing)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }

  try {
    let result = await api.file.write(rel, content, baseMtime)
    if (result.status === 'conflict') {
      const fresh = await api.file.read(rel).catch(() => null)
      if (!fresh) return { ok: false, error: '保存冲突，请重试' }
      if (fresh.content.trim() && !fresh.content.trimStart().startsWith(marker)) {
        return { ok: false, error: `「${rel}」已被修改为非本应用格式，已停止写入` }
      }
      result = await api.file.write(rel, content, fresh.mtime)
    }
    if (result.status !== 'ok') return { ok: false, error: '保存冲突，请重试' }

    // 自写回声被 watcher 抑制，手动补刷新
    void useVaultStore.getState().refreshTree()
    void refreshTitles()
    await useDocStore
      .getState()
      .refreshBufferFromDisk(rel)
      .catch(() => undefined)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
