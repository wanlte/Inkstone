import type { LearningNode, LearningPath } from './types'

export const PROGRESS_FILE = '学习进度.md'
export const PROGRESS_MARKER = '<!-- ai-learning-progress -->'

export interface ProgressEntry {
  title: string
  notePath: string
  done: boolean
}

export interface ProgressStage {
  name: string
  goal: string
  entries: ProgressEntry[]
}

export interface LearningProgress {
  scopeDir: string
  title: string
  summary: string
  stages: ProgressStage[]
}

export function serializeProgress(progress: LearningProgress): string {
  const lines: string[] = [PROGRESS_MARKER, `# 学习进度：${progress.title}`, '']
  lines.push(`教材范围：${progress.scopeDir || '根目录'}`)
  if (progress.summary) lines.push(`概述：${progress.summary}`)
  lines.push('')

  progress.stages.forEach((stage, stageIndex) => {
    lines.push(`## ${stageIndex + 1}. ${stage.name}`)
    if (stage.goal) lines.push(`目标：${stage.goal}`)
    for (const entry of stage.entries) {
      const check = entry.done ? 'x' : ' '
      const suffix = entry.notePath ? ` ｜ ${entry.notePath}` : ''
      lines.push(`- [${check}] ${entry.title}${suffix}`)
    }
    lines.push('')
  })

  return `${lines.join('\n').trimEnd()}\n`
}

export function parseProgress(text: string): LearningProgress | null {
  if (!text.trimStart().startsWith(PROGRESS_MARKER)) return null

  let title = ''
  let summary = ''
  let scopeDir = ''
  const stages: ProgressStage[] = []
  let currentStage: ProgressStage | null = null

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line === PROGRESS_MARKER) continue

    if (line.startsWith('# ')) {
      title = line
        .slice(2)
        .trim()
        .replace(/^学习进度[:：]\s*/, '')
        .trim()
      continue
    }

    if (line.startsWith('## ')) {
      const name = line
        .slice(3)
        .trim()
        .replace(/^\d+[.、]\s*/, '')
      currentStage = { name: name || '阶段', goal: '', entries: [] }
      stages.push(currentStage)
      continue
    }

    if (line.startsWith('目标：') || line.startsWith('目标:')) {
      if (currentStage) currentStage.goal = line.slice(3).trim()
      continue
    }

    if (line.startsWith('教材范围：') || line.startsWith('教材范围:')) {
      const scope = line.slice(5).trim()
      scopeDir = scope === '根目录' ? '' : scope
      continue
    }

    if (line.startsWith('概述：') || line.startsWith('概述:')) {
      summary = line.slice(3).trim()
      continue
    }

    const match = /^- \[( |x|X)\] (.+)$/.exec(line)
    if (match && currentStage) {
      const body = match[2]
      const splitAt = body.lastIndexOf(' ｜ ')
      let entryTitle = body
      let notePath = ''
      if (splitAt >= 0) {
        entryTitle = body.slice(0, splitAt).trim()
        notePath = body.slice(splitAt + 3).trim()
      }
      if (entryTitle) {
        currentStage.entries.push({
          title: entryTitle,
          notePath,
          done: match[1].toLowerCase() === 'x'
        })
      }
    }
  }

  if (stages.length === 0) return null
  return { scopeDir, title: title || '学习路径', summary, stages }
}

export function progressToPath(progress: LearningProgress): LearningPath {
  return {
    title: progress.title,
    summary: progress.summary,
    stages: progress.stages.map((stage, stageIndex) => ({
      name: stage.name,
      goal: stage.goal,
      nodes: stage.entries.map((entry, nodeIndex) => ({
        id: `s${stageIndex + 1}n${nodeIndex + 1}`,
        title: entry.title,
        notePath: entry.notePath,
        why: ''
      }))
    }))
  }
}

export function completedNodeIds(progress: LearningProgress): string[] {
  const ids: string[] = []
  progress.stages.forEach((stage, stageIndex) => {
    stage.entries.forEach((entry, nodeIndex) => {
      if (entry.done) ids.push(`s${stageIndex + 1}n${nodeIndex + 1}`)
    })
  })
  return ids
}

export function buildProgressFromPath(
  path: LearningPath,
  scopeDir: string,
  completed: ReadonlySet<string> = new Set()
): LearningProgress {
  return {
    scopeDir,
    title: path.title,
    summary: path.summary,
    stages: path.stages.map((stage) => ({
      name: stage.name,
      goal: stage.goal,
      entries: stage.nodes.map((node) => ({
        title: node.title,
        notePath: node.notePath,
        done: completed.has(node.id)
      }))
    }))
  }
}

export function mergeDone(next: LearningProgress, prev: LearningProgress | null): LearningProgress {
  if (!prev) return next
  const doneByPath = new Set<string>()
  const doneByTitle = new Set<string>()
  for (const stage of prev.stages) {
    for (const entry of stage.entries) {
      if (!entry.done) continue
      if (entry.notePath) doneByPath.add(entry.notePath)
      doneByTitle.add(entry.title)
    }
  }

  return {
    ...next,
    stages: next.stages.map((stage) => ({
      ...stage,
      entries: stage.entries.map((entry) => ({
        ...entry,
        done:
          (entry.notePath !== '' && doneByPath.has(entry.notePath)) ||
          doneByTitle.has(entry.title)
      }))
    }))
  }
}

export function buildProgressDigest(
  progress: LearningProgress | null,
  maxTitles = 12
): string {
  if (!progress) return ''

  const done: string[] = []
  const pending: string[] = []
  for (const stage of progress.stages) {
    for (const entry of stage.entries) {
      if (entry.done) done.push(entry.title)
      else pending.push(entry.title)
    }
  }

  const total = done.length + pending.length
  if (total === 0) return ''

  const clip = (titles: string[]): string => {
    const capped = titles.slice(0, maxTitles).join('、')
    return titles.length > maxTitles ? `${capped} 等 ${titles.length} 个` : capped
  }

  const doneText = done.length > 0 ? clip(done) : '（无）'
  const pendingText = pending.length > 0 ? clip(pending) : '（无）'
  return `已完成 ${done.length}/${total}：${doneText}；未完成：${pendingText}`
}

export function firstPendingNode(
  path: LearningPath,
  completed: ReadonlySet<string> | readonly string[]
): { stageName: string; node: LearningNode } | null {
  const done = completed instanceof Set ? completed : new Set(completed)
  for (const stage of path.stages) {
    for (const node of stage.nodes) {
      if (!done.has(node.id)) return { stageName: stage.name, node }
    }
  }
  return null
}
