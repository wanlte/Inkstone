import { useEffect, useMemo, useState } from 'react'
import { sanitizeFileStem } from '@shared/file-name'
import { buildNoteTemplate } from '@shared/note-template'
import { applyTemplate, templateVars } from '@shared/template'
import type { TemplateInfo, TreeNode } from '@shared/types'
import { api } from '../../api'
import { todayString } from '../../lib/today'
import { refreshTitles } from '../../lib/titles'
import { useDocStore } from '../../stores/docStore'
import { useVaultStore } from '../../stores/vaultStore'

interface BaseProps {
  onClose: () => void
}

type Props =
  | (BaseProps & { kind: 'new-note'; dirRel: string })
  | (BaseProps & { kind: 'new-html'; dirRel: string })
  | (BaseProps & { kind: 'new-dir'; dirRel: string })
  | (BaseProps & { kind: 'rename'; node: TreeNode })
  | (BaseProps & { kind: 'move'; node: TreeNode; nodes: TreeNode[] })

const DIALOG_TITLES: Record<Props['kind'], string> = {
  'new-note': '新建笔记',
  'new-html': '新建 HTML 页面',
  'new-dir': '新建文件夹',
  rename: '重命名笔记',
  move: '移动笔记'
}

function buildHtmlSkeleton(title: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>
  body { font-family: system-ui, "Microsoft YaHei", sans-serif; margin: 2rem; line-height: 1.7; }
</style>
</head>
<body>
  <h1>${title}</h1>
  <p>在这里编写页面内容，或让 AI 对话帮你生成。</p>
</body>
</html>
`
}

function parentDirOf(rel: string): string {
  return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
}

function baseNameOf(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1).replace(/\.(md|html?)$/i, '')
}

function collectDirs(nodes: TreeNode[]): string[] {
  const dirs: string[] = []
  const walk = (list: TreeNode[]): void => {
    for (const node of list) {
      if (node.type !== 'dir') continue
      dirs.push(node.path)
      walk(node.children)
    }
  }
  walk(nodes)
  return dirs
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function FileOpDialog(props: Props): React.JSX.Element {
  const relocateKind =
    props.kind === 'rename' || props.kind === 'move' ? props.kind : null
  const relocatePath =
    props.kind === 'rename' || props.kind === 'move' ? props.node.path : null
  const initialName = props.kind === 'rename' ? baseNameOf(props.node.name) : ''
  const initialDir = props.kind === 'move' ? parentDirOf(props.node.path) : ''

  const [name, setName] = useState(initialName)
  const [targetDir, setTargetDir] = useState(initialDir)
  const [templates, setTemplates] = useState<TemplateInfo[]>([])
  const [templatePath, setTemplatePath] = useState('')
  const [impact, setImpact] = useState<number | null>(null)
  const [updateLinks, setUpdateLinks] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const moveNodes = props.kind === 'move' ? props.nodes : null
  const dirs = useMemo(() => (moveNodes ? collectDirs(moveNodes) : []), [moveNodes])

  useEffect(() => {
    if (props.kind !== 'new-note') return
    let alive = true
    api.templates
      .list()
      .then((list) => {
        if (alive) setTemplates(list)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [props.kind])

  useEffect(() => {
    if (!relocatePath || !relocateKind) return
    let alive = true
    api.file
      .relocateImpact(relocatePath, relocateKind)
      .then((result) => {
        if (alive) setImpact(result.affected)
      })
      .catch(() => {
        if (alive) setImpact(0)
      })
    return () => {
      alive = false
    }
  }, [relocatePath, relocateKind])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') props.onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [props])

  const createNote = async (): Promise<void> => {
    const stem = sanitizeFileStem(name, '')
    if (!stem) {
      setError('文件名不能为空')
      return
    }
    const isHtml = props.kind === 'new-html'
    const dirRel =
      props.kind === 'new-note' || props.kind === 'new-html' ? props.dirRel : ''
    const fileName = `${stem}${isHtml ? '.html' : '.md'}`
    const rel = dirRel ? `${dirRel}/${fileName}` : fileName

    setSaving(true)
    setError(null)
    try {
      let content = isHtml
        ? buildHtmlSkeleton(stem)
        : buildNoteTemplate({ name: stem, date: todayString() })
      if (!isHtml && templatePath) {
        const template = templates.find((item) => item.path === templatePath)
        if (template) {
          const data = await api.file.read(template.path)
          content = applyTemplate(data.content, templateVars(stem))
          if (!content.endsWith('\n')) content += '\n'
        }
      }
      await api.file.create(rel, content)
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
      await useDocStore.getState().openFile(rel)
      props.onClose()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const createDir = async (): Promise<void> => {
    const stem = sanitizeFileStem(name, '')
    if (!stem) {
      setError('文件夹名不能为空')
      return
    }
    if (props.kind !== 'new-dir') return
    const rel = props.dirRel ? `${props.dirRel}/${stem}` : stem

    setSaving(true)
    setError(null)
    try {
      await api.file.mkdir(rel)
      await useVaultStore.getState().refreshTree()
      props.onClose()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const relocate = async (): Promise<void> => {
    if (!relocateKind || !relocatePath) return
    if (relocateKind === 'rename' && !sanitizeFileStem(name, '')) {
      setError('文件名不能为空')
      return
    }
    if (!(await useDocStore.getState().flushAll())) return

    setSaving(true)
    setError(null)
    try {
      const result =
        relocateKind === 'rename'
          ? // 主进程会按原文件类型补扩展名，这里去掉用户输入里多余的扩展名
            await api.file.rename(relocatePath, name.trim().replace(/\.[^./\\]+$/, ''), updateLinks)
          : await api.file.move(relocatePath, targetDir, updateLinks)
      useDocStore.getState().retargetFile(relocatePath, result.rel, result.mtime)
      if (result.updated > 0) {
        await useDocStore.getState().refreshBufferFromDisk(result.rel).catch(() => undefined)
      }
      await useVaultStore.getState().refreshTree()
      void refreshTitles()
      props.onClose()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = (): void => {
    if (saving) return
    if (props.kind === 'new-note' || props.kind === 'new-html') void createNote()
    else if (props.kind === 'new-dir') void createDir()
    else void relocate()
  }

  return (
    <div className="capture-mask" onClick={props.onClose}>
      <div className="capture-card" onClick={(event) => event.stopPropagation()}>
        <div className="ai-key-title">{DIALOG_TITLES[props.kind]}</div>

        {props.kind === 'new-note' && (
          <>
            <div className="op-path">位置：{props.dirRel || '知识库根目录'}</div>
            <input
              className="ai-input"
              placeholder="笔记标题"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSubmit()
              }}
            />
            <select
              className="ai-input"
              value={templatePath}
              onChange={(event) => setTemplatePath(event.target.value)}
            >
              <option value="">统一模板（推荐）</option>
              {templates.map((template) => (
                <option key={template.path} value={template.path}>
                  自定义模板：{template.name}
                </option>
              ))}
            </select>
            {templates.length === 0 && (
              <div className="op-hint">在知识库的「模板」文件夹放入 .md 后，可在这里选择骨架。</div>
            )}
          </>
        )}

        {props.kind === 'new-html' && (
          <>
            <div className="op-path">位置：{props.dirRel || '知识库根目录'}</div>
            <input
              className="ai-input"
              placeholder="页面名称（自动加 .html）"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSubmit()
              }}
            />
            <div className="op-hint">创建后默认打开预览，可切「源码」编辑，或让 AI 对话帮你生成内容。</div>
          </>
        )}

        {props.kind === 'new-dir' && (
          <>
            <div className="op-path">位置：{props.dirRel || '知识库根目录'}</div>
            <input
              className="ai-input"
              placeholder="文件夹名"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSubmit()
              }}
            />
          </>
        )}

        {props.kind === 'rename' && (
          <>
            <div className="op-path">原名称：{baseNameOf(props.node.name)}</div>
            <input
              className="ai-input"
              placeholder="新名称"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSubmit()
              }}
            />
          </>
        )}

        {props.kind === 'move' && (
          <>
            <div className="op-path">移动「{baseNameOf(props.node.name)}」到：</div>
            <select
              className="ai-input"
              value={targetDir}
              onChange={(event) => setTargetDir(event.target.value)}
            >
              <option value="">知识库根目录</option>
              {dirs.map((dir) => (
                <option key={dir} value={dir}>
                  {dir}
                </option>
              ))}
            </select>
          </>
        )}

        {relocateKind && (
          <div className="op-hint">
            {impact === null
              ? '正在统计引用…'
              : impact > 0
                ? `影响 ${impact} 处引用。`
                : '没有笔记引用它。'}
          </div>
        )}

        {relocateKind && impact !== null && impact > 0 && (
          <label className="op-check">
            <input
              type="checkbox"
              checked={updateLinks}
              onChange={(event) => setUpdateLinks(event.target.checked)}
            />
            {relocateKind === 'rename' ? '同时改写这些 [[引用]]' : '同时改写这些路径引用'}
          </label>
        )}

        {error && <div className="ai-error">{error}</div>}

        <div className="capture-actions">
          <button onClick={props.onClose}>取消</button>
          <button onClick={handleSubmit} disabled={saving}>
            {saving ? '处理中…' : props.kind === 'rename' || props.kind === 'move' ? '确定' : '创建'}
          </button>
        </div>
      </div>
    </div>
  )
}
