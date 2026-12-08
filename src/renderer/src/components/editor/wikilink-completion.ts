import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult
} from '@codemirror/autocomplete'
import type { Extension } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { TitleEntry } from '@shared/types'
import { getTitlesSync } from '../../lib/titles'

function score(entry: TitleEntry, typed: string): number {
  if (!typed) return 0
  const needle = typed.toLowerCase()
  const name = entry.name.toLowerCase()
  const fullPath = entry.path.toLowerCase().replace(/\.md$/i, '')
  if (name.startsWith(needle)) return 0
  if (name.includes(needle)) return 1
  if (fullPath.startsWith(needle)) return 2
  if (fullPath.includes(needle)) return 3
  return -1
}

function buildOptions(typed: string): Completion[] {
  const allTitles = getTitlesSync()
  const nameCounts = new Map<string, number>()
  for (const entry of allTitles) {
    nameCounts.set(entry.name, (nameCounts.get(entry.name) ?? 0) + 1)
  }

  const ranked = allTitles
    .map((entry) => ({ entry, rank: score(entry, typed) }))
    .filter((item) => item.rank >= 0)
    .sort(
      (a, b) =>
        a.rank - b.rank || a.entry.name.localeCompare(b.entry.name, 'zh-Hans-CN')
    )
    .slice(0, 50)

  const typedPath = typed.includes('/')
  return ranked.map(({ entry }) => {
    const duplicate = (nameCounts.get(entry.name) ?? 0) > 1
    const insertText = duplicate || typedPath ? entry.path.replace(/\.md$/i, '') : entry.name
    return {
      label: entry.name,
      detail: entry.path.replace(/\.md$/i, ''),
      apply: (view: EditorView, _completion: Completion, from: number, to: number): void => {
        const docLength = view.state.doc.length
        const after = view.state.sliceDoc(to, Math.min(to + 2, docLength))
        let replaceTo = to
        if (after.startsWith(']')) {
          replaceTo = to + (after.startsWith(']]') ? 2 : 1)
        }
        const insert = `${insertText}]]`
        view.dispatch({
          changes: { from, to: replaceTo, insert },
          selection: { anchor: from + insert.length }
        })
      }
    }
  })
}

function wikiLinkSource(context: CompletionContext): CompletionResult | null {
  const match = context.matchBefore(/\[\[[^\[\]|#\n]*$/)
  if (!match) return null
  const from = match.from + 2
  const typed = context.state.sliceDoc(from, context.pos)
  const options = buildOptions(typed)
  if (options.length === 0 && !context.explicit) return null
  return { from, options, validFor: /^[^\[\]|#\n]*$/ }
}

export function wikiLinkCompletion(): Extension {
  return autocompletion({ override: [wikiLinkSource], icons: false })
}
