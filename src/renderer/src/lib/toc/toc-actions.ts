/** 目录入口动作（渲染进程副作用）：只操作 uiStore / tocStore */
import { useTocStore } from '../../stores/tocStore'
import { useUiStore } from '../../stores/uiStore'

export function openTocDrawer(): void {
  useUiStore.getState().setDrawerTab('toc')
}

export function openTocAndGenerate(): void {
  useTocStore.getState().setMode('ai')
  openTocDrawer()
  void useTocStore.getState().generate()
}
