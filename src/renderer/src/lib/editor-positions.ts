export interface EditorPosition {
  anchor: number
  head: number
  scrollTop: number
}

const positions = new Map<string, EditorPosition>()

export function getEditorPosition(path: string): EditorPosition | null {
  return positions.get(path) ?? null
}

export function setEditorPosition(path: string, position: EditorPosition): void {
  positions.set(path, position)
}

export function clearEditorPositions(): void {
  positions.clear()
}
