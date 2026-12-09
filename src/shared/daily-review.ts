import type { DailyReviewCandidate } from './types'

const DAY_MS = 24 * 60 * 60 * 1000
const MIN_AGE_DAYS = 7
const POOL_LIMIT = 60

export const DAILY_REVIEW_SIZE = 3

function hash32(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** 从 7 天前的低链接笔记中，按日期与批次稳定挑选回顾条目 */
export function selectDailyReview(
  candidates: DailyReviewCandidate[],
  dateKey: string,
  batch = 0,
  exclude: string[] = []
): DailyReviewCandidate[] {
  const today = new Date(`${dateKey}T00:00:00`)
  if (Number.isNaN(today.getTime())) return []

  const cutoff = today.getTime() - MIN_AGE_DAYS * DAY_MS
  const excluded = new Set(exclude)
  const pool = candidates
    .filter(
      (candidate) =>
        Boolean(candidate.path) &&
        Number.isFinite(candidate.mtime) &&
        candidate.mtime <= cutoff &&
        !excluded.has(candidate.path)
    )
    .sort(
      (a, b) =>
        a.linkCount - b.linkCount ||
        a.mtime - b.mtime ||
        a.path.localeCompare(b.path, 'zh-Hans-CN')
    )
    .slice(0, POOL_LIMIT)

  return pool
    .map((candidate) => ({
      candidate,
      rank: hash32(`${dateKey}#${batch}#${candidate.path}`)
    }))
    .sort(
      (a, b) =>
        a.rank - b.rank || a.candidate.path.localeCompare(b.candidate.path, 'zh-Hans-CN')
    )
    .slice(0, DAILY_REVIEW_SIZE)
    .map((item) => item.candidate)
}
