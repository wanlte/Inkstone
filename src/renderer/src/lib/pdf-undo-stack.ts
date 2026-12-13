/**
 * 会话内 PDF 编辑撤销栈（零依赖纯类）。
 *
 * 注意：本撤销栈是会话内内存态，重启应用会清空；
 * .archive 备份作为持久化兜底仍然保留。
 *
 * 元素是渲染层会话内的 ArrayBuffer 快照，涉及 pdfjs / DOM 侧语义，
 * 放在 renderer/lib 而非 shared（shared 还被主进程引用，语义不当）。
 */
export class PdfUndoStack<T> {
  private readonly items: T[] = []

  /** 压入一份「修改前」的快照 */
  push(snapshot: T): void {
    this.items.push(snapshot)
  }

  /** 弹出最近一次快照（LIFO）；栈空时返回 undefined */
  pop(): T | undefined {
    return this.items.pop()
  }

  /** 清空全部快照 */
  clear(): void {
    this.items.length = 0
  }

  /** 当前可撤销步数 */
  get size(): number {
    return this.items.length
  }
}
