/**
 * 底部输入区「拖拽上沿调高度」的通用逻辑。
 * 高度存 sessionStorage，同一会话内切换面板不丢失；双击手柄复位。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

export interface DragHeightOptions {
  /** sessionStorage 键名，按输入区区分 */
  storageKey: string
  min: number
  max: number
  initial: number
}

export interface DragHeightHandle {
  height: number
  /** 绑到拖拽手柄的 onPointerDown */
  onHandlePointerDown: (event: React.PointerEvent<HTMLElement>) => void
  /** 绑到拖拽手柄的 onDoubleClick，复位为 initial */
  onHandleDoubleClick: () => void
  /** 是否由用户手动调整过（用于 toggle 复位按钮显隐） */
  custom: boolean
}

function readSaved(key: string, fallback: number): number {
  try {
    const raw = Number(window.sessionStorage.getItem(key))
    if (Number.isFinite(raw) && raw > 0) return raw
  } catch {
    // sessionStorage 不可用时退回默认高度
  }
  return fallback
}

export function useDragHeight(options: DragHeightOptions): DragHeightHandle {
  const { storageKey, min, max, initial } = options
  const clamp = useCallback(
    (value: number): number => Math.min(max, Math.max(min, Math.round(value))),
    [min, max]
  )

  const [height, setHeight] = useState<number>(() => clamp(readSaved(storageKey, initial)))
  const [custom, setCustom] = useState<boolean>(() => readSaved(storageKey, 0) !== 0)

  // 拖拽回调里读最新高度，避免闭包拿到过期状态
  const heightRef = useRef(height)
  useEffect(() => {
    heightRef.current = height
  }, [height])

  const onHandlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      // 阻止默认行为，避免拖拽时选中文本或触发窗口拖动
      event.preventDefault()
      const startY = event.clientY
      const startHeight = heightRef.current
      document.body.classList.add('composer-resizing')

      const onMove = (moveEvent: PointerEvent): void => {
        // 手柄在输入区上沿：鼠标上移（clientY 变小）应让输入区变高
        setHeight(clamp(startHeight - (moveEvent.clientY - startY)))
      }
      const onUp = (): void => {
        document.body.classList.remove('composer-resizing')
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        setCustom(true)
        try {
          window.sessionStorage.setItem(storageKey, String(heightRef.current))
        } catch {
          // 存不了就只在本次会话内存里生效
        }
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    },
    [clamp, storageKey]
  )

  const onHandleDoubleClick = useCallback(() => {
    const next = clamp(initial)
    setHeight(next)
    setCustom(false)
    try {
      window.sessionStorage.removeItem(storageKey)
    } catch {
      // 忽略
    }
  }, [clamp, initial, storageKey])

  return { height, onHandlePointerDown, onHandleDoubleClick, custom }
}
