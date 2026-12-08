import type { TitleEntry } from '@shared/types'
import { api } from '../api'

let titles: TitleEntry[] = []

export function getTitlesSync(): TitleEntry[] {
  return titles
}

export async function refreshTitles(): Promise<void> {
  try {
    titles = await api.links.titles()
  } catch {
    // 索引尚未就绪时保留旧快照
  }
}
