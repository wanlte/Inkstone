/** 目录跳转桥接：与 editor-bridge 同构的「注册-调用」范式，四种落点共用实现 */
export interface TocBridge<A> {
  register: (cb: ((arg: A) => boolean) | null) => () => void
  goto: (arg: A) => boolean
  has: () => boolean
}

export function createTocBridge<A>(): TocBridge<A> {
  let cb: ((arg: A) => boolean) | null = null
  return {
    register(next) {
      cb = next
      return () => {
        if (cb === next) cb = null
      }
    },
    goto(arg) {
      return cb ? cb(arg) : false
    },
    has() {
      return cb !== null
    }
  }
}

/** 预览标题锚点 / Word iframe 锚点 / PDF 页码 / PPT 幻灯片序号 */
export const previewAnchorBridge = createTocBridge<string>()
export const wordAnchorBridge = createTocBridge<string>()
export const pdfPageBridge = createTocBridge<number>()
export const pptSlideBridge = createTocBridge<number>()
