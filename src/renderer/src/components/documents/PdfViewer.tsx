import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PageViewport } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import rendererUrl from 'pdfjs-dist/build/pdf.renderer.min.mjs?url'
import { api } from '../../api'
import { useDocStore } from '../../stores/docStore'
import {
  addHighlight,
  addWatermark,
  deletePages,
  extractPages,
  fillForm,
  listFormFields,
  mergePdf,
  movePage,
  replaceText,
  rotatePage,
  type PdfEditResult
} from '../../lib/pdf-edit'
import { PdfUndoStack } from '../../lib/pdf-undo-stack'
import { runTool } from '../../lib/tools/runner'
import { pdfPageBridge } from '../../lib/toc/toc-bridge'

GlobalWorkerOptions.workerSrc = workerUrl
GlobalWorkerOptions.rendererSrc = rendererUrl

const MIN_SCALE = 0.5
const MAX_SCALE = 3
const SCALE_STEP = 0.25

type ToolName = 'rotate' | 'delete' | 'extract' | 'watermark' | 'highlight' | 'rewrite' | 'form' | 'merge' | 'split' | 'pagenum'

interface Props {
  data: ArrayBuffer
  docKey: string
}

interface Selection {
  x: number
  y: number
  width: number
  height: number
}

/** 编辑模式的 UI 状态按文件路径保存，避免编辑保存后重挂载丢失 */
function editModeKey(path: string): string {
  return `lkb-pdf-edit:${path}`
}

/**
 * 会话内撤销栈按文档路径保存在模块级注册表。
 * DocumentViewer 用 key={path#binaryRev} 挂载查看器，每次保存 binaryRev 自增会重挂载
 * PdfViewer；若只放在组件 useRef 内，保存后栈即丢失，无法连续撤销。注册表跨重挂载保留。
 * 按 path 隔离天然避免把 A 文档快照撤销到 B 文档；真正的跨文档切换会清掉旧文档栈。
 * 本撤销栈是会话内内存态，重启应用会清空；.archive 备份作为持久化兜底仍然保留。
 */
const undoStacks = new Map<string, PdfUndoStack<ArrayBuffer>>()
let activeUndoPath: string | null = null

function acquireUndoStack(path: string): PdfUndoStack<ArrayBuffer> {
  if (activeUndoPath !== null && activeUndoPath !== path) {
    // 跨文档切换：清空旧文档的会话撤销栈并重置深度（由新挂载的 undoDepth 初值完成）
    undoStacks.get(activeUndoPath)?.clear()
    undoStacks.delete(activeUndoPath)
  }
  activeUndoPath = path
  let stack = undoStacks.get(path)
  if (!stack) {
    stack = new PdfUndoStack<ArrayBuffer>()
    undoStacks.set(path, stack)
  }
  return stack
}

export function PdfViewer({ data, docKey }: Props): React.JSX.Element {
  const path = useDocStore((s) => s.path) ?? ''
  // useRef 持有按 path 共享的撤销栈实例；重挂载后仍指向同一会话栈
  const undoStackRef = useRef<PdfUndoStack<ArrayBuffer> | null>(null)
  if (undoStackRef.current === null) {
    undoStackRef.current = acquireUndoStack(path)
  }
  // 可撤销步数：按钮禁用 + 深度显示；重挂载时从会话栈恢复
  const [undoDepth, setUndoDepth] = useState(() => undoStackRef.current?.size ?? 0)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const viewportRef = useRef<PageViewport | null>(null)
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [page, setPage] = useState(1)
  const [scale, setScale] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editMode, setEditMode] = useState(() => sessionStorage.getItem(editModeKey(path)) === '1')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [fontBytes, setFontBytes] = useState<ArrayBuffer | null>(null)
  const [formFields, setFormFields] = useState<Array<{ name: string; type: string }>>([])

  // 弹窗状态
  const [dialog, setDialog] = useState<ToolName | null>(null)
  const [dialogValue, setDialogValue] = useState('')
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [formValues, setFormValues] = useState<Record<string, string>>({})

  // canvas 框选
  const [selecting, setSelecting] = useState<Selection | null>(null)
  const dragStart = useRef<{ x: number; y: number } | null>(null)
  const needsSelection = dialog === 'highlight' || dialog === 'rewrite'

  const flash = useCallback((text: string) => {
    setNotice(text)
    window.setTimeout(() => setNotice(null), 2600)
  }, [])

  const renderPage = useCallback(
    async (target: number, nextScale: number): Promise<void> => {
      const doc = docRef.current
      const canvas = canvasRef.current
      if (!doc || !canvas) return

      renderTaskRef.current?.cancel()
      const pdfPage = await doc.getPage(target)
      const viewport = pdfPage.getViewport({ scale: nextScale * window.devicePixelRatio })
      viewportRef.current = viewport
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      canvas.style.width = `${Math.floor(viewport.width / window.devicePixelRatio)}px`
      canvas.style.height = `${Math.floor(viewport.height / window.devicePixelRatio)}px`

      const task = pdfPage.render({ canvasContext: ctx, viewport, canvas })
      renderTaskRef.current = task as unknown as { cancel: () => void }
      try {
        await task.promise
      } catch (err) {
        if ((err as { name?: string }).name !== 'RenderingCancelledException') throw err
      }
    },
    []
  )

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)

    const task = getDocument({ data: data.slice(0) })
    task.promise
      .then(async (pdf) => {
        if (!alive) return
        docRef.current = pdf
        setNumPages(pdf.numPages)
        setPage(1)
        await renderPage(1, 1)
        if (alive) setLoading(false)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      })

    return () => {
      alive = false
      renderTaskRef.current?.cancel()
      renderTaskRef.current = null
      void task.destroy()
      docRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey])

  // 跨文档清空：docKey = path#binaryRev，保存后会变化，故只按 path 判断真正的文档切换。
  // 重挂载同一文档时 acquireUndoStack 为空操作，撤销历史与深度保持不变。
  useEffect(() => {
    undoStackRef.current = acquireUndoStack(path)
    setUndoDepth(undoStackRef.current.size)
  }, [path])

  // 进入编辑模式时按需加载系统字体与表单域
  useEffect(() => {
    if (!editMode) return
    void api.file.systemFont().then((font) => setFontBytes(font))
    void listFormFields(data).then(setFormFields).catch(() => setFormFields([]))
  }, [editMode, docKey, data])

  const toggleEditMode = (): void => {
    const next = !editMode
    setEditMode(next)
    if (next) sessionStorage.setItem(editModeKey(path), '1')
    else sessionStorage.removeItem(editModeKey(path))
    setDialog(null)
    setSelecting(null)
  }

  const goto = (next: number): void => {
    if (next < 1 || next > numPages) return
    setPage(next)
    void renderPage(next, scale)
  }

  const gotoRef = useRef<(n: number) => void>(() => undefined)
  gotoRef.current = goto

  useEffect(
    () =>
      pdfPageBridge.register((page) => {
        if (page < 1 || page > numPages) return false
        gotoRef.current(page)
        return true
      }),
    [numPages]
  )

  const zoom = (delta: number): void => {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale + delta))
    if (next === scale) return
    setScale(next)
    void renderPage(page, next)
  }

  /** 统一执行编辑：应用纯函数 → 写回磁盘 → 刷新查看器 */
  const applyEdit = async (
    operation: (bytes: ArrayBuffer) => Promise<PdfEditResult>
  ): Promise<void> => {
    setBusy(true)
    setDialogError(null)
    try {
      const result = await operation(data)
      // Q3/G7：覆盖式编辑前先备份原文件到 .archive（持久化兜底，保留不动）
      await api.file.backup(path)
      // 会话内撤销：保存前压入「修改前」的当前文件快照（data 是本次编辑的原始内容），
      // 不能压成 result.data。saveBinaryDoc 更新 binaryRev → 视图重渲染。
      undoStackRef.current?.push(data.slice(0))
      setUndoDepth(undoStackRef.current?.size ?? 0)
      const saved = await useDocStore.getState().saveBinaryDoc(path, result.data)
      if (!saved.ok) throw new Error(saved.error ?? '保存失败')
      flash(result.message)
      setDialog(null)
      setSelecting(null)
      setDialogValue('')
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const openTool = (tool: ToolName): void => {
    setDialog(tool)
    setDialogError(null)
    setDialogValue('')
    setSelecting(null)
  }

  /** canvas 框选：借助 pdfjs viewport 转换为 PDF 坐标（左下原点，自动处理缩放/旋转） */
  const toPdfRect = (sel: Selection) => {
    const viewport = viewportRef.current
    if (!viewport) return null
    const dpr = window.devicePixelRatio
    // 框选来自 CSS 像素，viewport 含 dpr 缩放，先换算到设备像素再转 PDF 点
    const [x1, yTop] = viewport.convertToPdfPoint(sel.x * dpr, sel.y * dpr)
    const [x2, yBottom] = viewport.convertToPdfPoint(
      (sel.x + sel.width) * dpr,
      (sel.y + sel.height) * dpr
    )
    return {
      x: Math.min(x1, x2),
      y: Math.min(yTop, yBottom),
      width: Math.abs(x2 - x1),
      height: Math.abs(yTop - yBottom)
    }
  }

  const onMouseDown = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!needsSelection) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragStart.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const onMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!needsSelection || !dragStart.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    setSelecting({
      x: Math.min(dragStart.current.x, x),
      y: Math.min(dragStart.current.y, y),
      width: Math.abs(x - dragStart.current.x),
      height: Math.abs(y - dragStart.current.y)
    })
  }

  const onMouseUp = () => {
    dragStart.current = null
  }

  const confirmDialog = (): void => {
    if (!dialog) return
    const pageIndex = page - 1

    if (dialog === 'rotate') {
      void applyEdit((b) => rotatePage(b, pageIndex, 90))
    } else if (dialog === 'delete') {
      void applyEdit((b) => deletePages(b, [pageIndex]))
    } else if (dialog === 'extract') {
      void applyEdit((b) => extractPages(b, [pageIndex]))
    } else if (dialog === 'watermark') {
      void applyEdit((b) => addWatermark(b, dialogValue))
    } else if (dialog === 'form') {
      void applyEdit((b) => fillForm(b, formValues))
    } else if (dialog === 'highlight' || dialog === 'rewrite') {
      if (!selecting || selecting.width < 3 || selecting.height < 3) {
        setDialogError('请先在页面上拖拽框选一个区域')
        return
      }
      if (!dialogValue.trim()) {
        setDialogError(dialog === 'rewrite' ? '请输入替换后的文字' : '请输入批注内容')
        return
      }
      const rect = toPdfRect(selecting)
      if (!rect) return
      if (dialog === 'highlight') {
        void applyEdit((b) => addHighlight(b, pageIndex, rect, 'yellow'))
      } else {
        void applyEdit((b) => replaceText(b, pageIndex, rect, dialogValue, fontBytes))
      }
    } else if (dialog === 'merge') {
      // 合并通过 input file 触发，不在此处理
    } else if (dialog === 'split' || dialog === 'pagenum') {
      const options = {
        pageRanges: dialog === 'split' ? dialogValue : undefined,
        start: dialog === 'pagenum' && dialogValue.trim() ? Number(dialogValue) || 1 : undefined
      }
      void import('../../lib/tools/handlers')
        .then(() => runTool(dialog === 'split' ? 'pdf-split' : 'pdf-add-page-numbers', path, options))
        .then((outputs) => {
          flash(`${outputs.length} 个产物已生成：${outputs.map((o) => o.split('/').pop()).join('、')}`)
          setDialog(null)
          setDialogValue('')
        })
        .catch((e) => setDialogError(e instanceof Error ? e.message : String(e)))
    }
  }

  const onMergeFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setDialogError(null)
    try {
      const extra = await file.arrayBuffer()
      const result = await mergePdf(data, extra, page - 1)
      // Q3/G7：合并同样会覆盖当前文件，保存前先备份原文件到 .archive（与编辑分支对称）
      await api.file.backup(path)
      // 合并同样覆盖当前文件：保存前压入「合并前」快照，走同一撤销栈
      undoStackRef.current?.push(data.slice(0))
      setUndoDepth(undoStackRef.current?.size ?? 0)
      const saved = await useDocStore.getState().saveBinaryDoc(path, result.data)
      if (!saved.ok) throw new Error(saved.error ?? '保存失败')
      flash(result.message)
      setDialog(null)
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  /** 会话内撤销：弹出最近一份「修改前」快照并覆盖写回原路径（不新建文件） */
  const undo = async (): Promise<void> => {
    const stack = undoStackRef.current
    if (!stack) return
    const snapshot = stack.pop()
    if (!snapshot) return
    setBusy(true)
    setDialogError(null)
    try {
      const saved = await useDocStore.getState().saveBinaryDoc(path, snapshot)
      if (!saved.ok) {
        // 写回失败：把快照压回去，保证还能再试一次，不破坏栈内容
        stack.push(snapshot)
        throw new Error(saved.error ?? '撤销失败')
      }
      // saveBinaryDoc 更新 binaryRev → 视图重渲染，回到修改前的状态
      setUndoDepth(stack.size)
      flash('已撤销上一步修改')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setDialogError(`撤销失败：${message}`)
      flash(`撤销失败：${message}`)
    } finally {
      setBusy(false)
    }
  }

  const dialogTitle = useMemo(() => {
    const titles: Record<ToolName, string> = {
      rotate: '旋转当前页',
      delete: '删除当前页',
      extract: '提取当前页',
      watermark: '添加水印',
      highlight: '添加高亮',
      rewrite: '改写文字',
      form: '填写表单',
      merge: '合并 PDF',
      split: '按页码范围拆分',
      pagenum: '添加页码'
    }
    return dialog ? titles[dialog] : ''
  }, [dialog])

  return (
    <div className="doc-viewer pdf-viewer">
      <div className="doc-toolbar">
        <span className="doc-toolbar-name" title={path}>
          {path.split('/').pop()}
        </span>
        <span className="spacer" />
        <button
          className={`pdf-edit-toggle ${editMode ? 'on' : ''}`}
          onClick={toggleEditMode}
          title={editMode ? '退出编辑模式' : '进入编辑模式'}
        >
          {editMode ? '编辑中' : '编辑'}
        </button>
        <span className="doc-tool-sep" />
        <button className="doc-tool-btn" disabled={page <= 1 || loading} title="上一页" onClick={() => goto(page - 1)}>‹</button>
        <span className="doc-page-indicator">{numPages > 0 ? `${page} / ${numPages}` : '—'}</span>
        <button className="doc-tool-btn" disabled={page >= numPages || loading} title="下一页" onClick={() => goto(page + 1)}>›</button>
        <span className="doc-tool-sep" />
        <button className="doc-tool-btn" disabled={scale <= MIN_SCALE || loading} title="缩小" onClick={() => zoom(-SCALE_STEP)}>−</button>
        <span className="doc-scale-indicator">{Math.round(scale * 100)}%</span>
        <button className="doc-tool-btn" disabled={scale >= MAX_SCALE || loading} title="放大" onClick={() => zoom(SCALE_STEP)}>+</button>
      </div>

      {editMode && (
        <div className="pdf-edit-bar">
          <button disabled={busy} onClick={() => openTool('rotate')} title="顺时针旋转当前页 90°">旋转</button>
          <button disabled={busy} onClick={() => openTool('delete')} title="删除当前页">删除页</button>
          <button disabled={busy} onClick={() => openTool('extract')} title="把当前页提取为新 PDF">提取页</button>
          <button disabled={busy} onClick={() => void applyEdit((b) => movePage(b, page - 1, 'up')).catch((e) => flash(e.message))} title="上移当前页">↑ 上移</button>
          <button disabled={busy} onClick={() => void applyEdit((b) => movePage(b, page - 1, 'down')).catch((e) => flash(e.message))} title="下移当前页">↓ 下移</button>
          <span className="doc-tool-sep" />
          <button disabled={busy} onClick={() => openTool('watermark')}>水印</button>
          <button disabled={busy} onClick={() => openTool('highlight')}>高亮</button>
          <button disabled={busy} onClick={() => openTool('rewrite')} title="改写文字：框选原文区域后直接替换（移除原文后原位写入）">改写</button>
          <button disabled={busy} onClick={() => openTool('form')}>表单</button>
          <button disabled={busy} onClick={() => openTool('merge')}>合并</button>
          <button disabled={busy} onClick={() => openTool('split')} title="按页码范围拆分为多个新 PDF">拆分…</button>
          <button disabled={busy} onClick={() => openTool('pagenum')} title="添加页码并生成新 PDF">页码…</button>
          <span className="doc-tool-sep" />
          <button disabled={busy || undoDepth === 0} onClick={() => void undo()} title="回到上一次修改前的状态">↩ 撤销</button>
          {undoDepth > 0 && <span className="doc-page-indicator" title="可撤销步数">({undoDepth})</span>}
        </div>
      )}

      {notice && <div className="pdf-edit-notice">{notice}</div>}
      {busy && <div className="pdf-edit-busy">正在处理…</div>}

      <div className="doc-canvas-area">
        {error && <div className="doc-error">PDF 解析失败：{error}</div>}
        {loading && !error && <div className="doc-loading">正在打开 PDF…</div>}
        <div className="pdf-canvas-wrap">
          <canvas
            ref={canvasRef}
            className={`pdf-canvas ${needsSelection ? 'selectable' : ''}`}
            hidden={error !== null}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
          />
          {selecting && <div className="pdf-selection" style={{ left: selecting.x, top: selecting.y, width: selecting.width, height: selecting.height }} />}
        </div>
      </div>

      {dialog && (
        <div
          className={`pdf-dialog-mask ${needsSelection ? 'select-mode' : ''}`}
          onClick={() => { if (!needsSelection) setDialog(null) }}
        >
          <div className="pdf-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="pdf-dialog-head">
              <strong>{dialogTitle}</strong>
              <button onClick={() => setDialog(null)}>×</button>
            </div>
            <div className="pdf-dialog-body">
              {dialog === 'rotate' && <p>将第 {page} 页顺时针旋转 90°？</p>}
              {dialog === 'delete' && <p className="pdf-warn">确定删除第 {page} 页？保存后无法撤销（可关闭文件不保存来放弃）。</p>}
              {dialog === 'extract' && <p>把第 {page} 页提取为一个只含该页的新 PDF，并覆盖当前文件？原文件其他页会丢失，建议先备份。</p>}
              {dialog === 'watermark' && (
                <>
                  <label>水印文字</label>
                  <input value={dialogValue} onChange={(e) => setDialogValue(e.target.value)} placeholder="例如：仅供内部使用" autoFocus />
                </>
              )}
              {(dialog === 'highlight' || dialog === 'rewrite') && (
                <>
                  <p className="pdf-hint">
                    {dialog === 'rewrite'
                      ? '在下方页面拖拽框选要改写的文字区域，然后输入新文字。会直接从 PDF 内容流移除原文并原位写入新文字；扫描件/图片无法定位原文时改用背景色遮盖。'
                      : '在下方页面拖拽框选要高亮的区域。'}
                  </p>
                  <label>{dialog === 'rewrite' ? '替换文字' : '批注内容'}</label>
                  <input value={dialogValue} onChange={(e) => setDialogValue(e.target.value)} placeholder={dialog === 'rewrite' ? '输入新文字' : '输入批注'} />
                  {dialog === 'rewrite' && !fontBytes && <p className="pdf-warn">未找到中文字体，中文可能无法正常写入。</p>}
                </>
              )}
              {dialog === 'form' && (
                formFields.length === 0 ? (
                  <p className="pdf-hint">该 PDF 没有可填写的表单域。</p>
                ) : (
                  formFields.map((field) => (
                    <div className="pdf-form-row" key={field.name}>
                      <label title={field.name}>{field.name}</label>
                      <input
                        value={formValues[field.name] ?? ''}
                        onChange={(e) => setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                      />
                    </div>
                  ))
                )
              )}
              {dialog === 'merge' && (
                <>
                  <p>选择另一个 PDF 文件，将其页面插入到当前页之后。</p>
                  <input type="file" accept="application/pdf,.pdf" onChange={(e) => void onMergeFile(e)} />
                </>
              )}
              {dialog === 'split' && (
                <>
                  <p>输入页码范围，每组生成一个新 PDF；原文件保留。</p>
                  <input value={dialogValue} onChange={(e) => setDialogValue(e.target.value)} placeholder="例如：1-3, 5, 8-10" autoFocus />
                </>
              )}
              {dialog === 'pagenum' && (
                <>
                  <p>在原文件同目录生成带页码的新 PDF，原文件保留。</p>
                  <label>起始页码</label>
                  <input value={dialogValue} onChange={(e) => setDialogValue(e.target.value)} placeholder="默认 1" />
                </>
              )}
              {dialogError && <div className="pdf-dialog-error">{dialogError}</div>}
            </div>
            <div className="pdf-dialog-foot">
              <button onClick={() => setDialog(null)}>取消</button>
              {dialog !== 'merge' && (
                <button className="primary" disabled={busy || dialog === 'form' && formFields.length === 0} onClick={confirmDialog}>确定</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
