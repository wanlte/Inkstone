# 文件处理工具集 P0 实施计划

**目标：** 在「本地知识库」里打通产物读写/可见/删除/备份/任务反馈六条基础设施通道，并在此之上交付 4 组共 8 个 P0 工具（Word/PPT/PDF → md 笔记、AI 摘要笔记、PDF 拆分与页码、CSV ↔ md 表格）。

**架构：** 纯函数集中在 `src/shared/`（vitest 在 node 下可直接测），文档解析在 `src/renderer/src/lib/tools/`（复用已验证的 mammoth / JSZip / pdfjs 链路，双路径以兼容 node 测试与浏览器运行），写盘/备份/AI 在 Electron 主进程新增 4 条 IPC；渲染端用一个 `ToolRunner` 统一「读 → 解析 → 命名 → 写 → 记事件 → 刷树 → 报任务」，三个 UI 入口全部从 `tool-registry.ts` 渲染。**顶栏零新增按钮**。

**技术栈：** Electron + React + Zustand + TypeScript + vitest；已有依赖 `pdfjs-dist` / `pdf-lib` / `@pdf-lib/fontkit` / `mammoth` / `jszip` / `markdown-it` / `pptxgenjs`，**P0 新增依赖数 = 0**。

---

## 0. 执行前必读

### 0.1 工作目录与基线

```bash
# 所有命令都在此目录执行（下文所有命令均以此为前提）
cd "C:/Users/wanlite/.config/superpowers/worktrees/本地知识库/feat-file-tools-p0"
git branch --show-current   # 必须输出 feat/file-tools-p0
git rev-parse --short HEAD  # 本计划基线为 5127f6b
```

基线已验证：`pnpm typecheck` 通过、`pnpm vitest run` 为 48 文件 348 用例全绿、`pnpm build` 成功。

### 0.2 每个任务的固定节奏（不得跳过）

1. **Step 1 RED**：按任务给出的完整代码新建/修改测试文件。
2. **Step 2 验证 RED**：运行给定命令，**必须看到指定报错**；若直接 PASS，说明测试没测到点子上，停下来改测试。
3. **Step 3 GREEN**：按任务给出的完整代码修改生产文件。
4. **Step 4 验证 GREEN**：运行测试 + `pnpm typecheck`，必须全绿。
5. **Step 5 Commit**：逐字复制给定 git 命令。

提交信息前缀统一：`feat(tools):` / `fix(tools):` / `refactor(tools):` / `test(tools):`。

### 0.3 已实测的技术前提（执行者不必再验证，直接照用）

| 事实 | 验证方式 | 对实现的约束 |
| --- | --- | --- |
| `mammoth` 在 **node/vitest** 下只认 `{ buffer }`，在 **浏览器/vite** 下只认 `{ arrayBuffer }` | 实际构造最小 docx，两种选项分别调用 | `docx-extract.ts` 必须用 `typeof Buffer !== 'undefined'` 双路径；渲染进程 `nodeIntegration: false`（`src/main/index.ts:28-32`），浏览器路径一定走 `arrayBuffer` |
| `pdfjs-dist/legacy/build/pdf.mjs` 在 vitest/node 下可用，`getTextContent()` 能取到中文以外的标准字体文本 | 用 pdf-lib 生成 3 页 PDF 后抽取 | 纯排版逻辑放 `src/shared/pdf-text-layout.ts`（可单测），pdfjs 取文放 renderer（已有 worker 配置） |
| `pdf-lib` 在 node 下 `copyPages` / `drawText` / `embedFont(StandardFonts.Helvetica)` 全部可用 | 实际生成 + 拆页 + 写页码 | C1/C2 纯函数可完整单测，无需 mock |
| `new TextDecoder('gbk')` 在 Node v22 可用；`new TextDecoder('utf-8', { fatal: true })` 可用 | 实测解码 GBK `0xD6D0CEC4` → `中文` | D1 编码探测无需新依赖 |
| `jszip` 在 vitest/node 下可用 | 实际读写 zip | A3 可构造最小 pptx 做单测 |

### 0.4 固化的 9 项决策（实现中任何与之冲突的写法都视为缺陷）

| 决策 | 落地位置 |
| --- | --- |
| Q1 产物与源文件同目录 | `ToolRunner` 的 `parentDirOf(rel)` |
| Q2 重名追加 `-2/-3`，收敛到单一函数 | `src/shared/next-free-rel.ts` 的 `nextFreeRel()`，**任何工具不得自行拼名** |
| Q3 破坏性操作前备份到 `.archive` | `backupToArchive()` + `PdfViewer.applyEdit` |
| Q4 抽取笔记套 `buildNoteTemplate` | `src/shared/doc-note.ts` 的 `buildDocNote()` |
| Q5 AI 工具默认开启、可单独关 | `tool-registry.ts` 的 `needsAi` + 右键子菜单勾选框 |
| Q6 只让产物进文件树，源类型不扩 | `isToolFile` 并入 `isViewableFile`；P0 白名单只含 `.csv`（它既是 md→csv 的产物，又是 csv→md 的输入，见 §7 风险 R1） |
| Q7 不引入 LibreOffice | 无相关代码 |
| Q8 80MB 上限、并发 1–2、产物不进 `binaryBuffers` | `ToolRunner` 串行 await；产物只写盘不 `openFile` |
| Q9 P0 全做 | 本计划 34 个任务 |

### 0.5 批次与检查点

| 批次 | 任务 | 结束后检查点 | 可否并行 |
| --- | --- | --- | --- |
| **A 基础设施** | T1–T10 | `pnpm vitest run && pnpm typecheck && pnpm build` 全绿；手动在文件树右键一个 PDF 能看到「工具 ▸」且能「移入 .archive」 | T1/T2/T3 可并行（不同文件）；T4–T8 串行（共享 file-ops/ipc）；T9/T10 可与 T4–T8 并行 |
| **B 文档→笔记** | T11–T16、T19–T22、T24 | 三个工具各生成一篇带模板头的 md；PDF 产物含折扣声明 | T11–T16 可并行（纯函数/适配器，互不依赖）；T19 必须先于 T20–T22；T20–T22 串行（共享 handlers/index.ts）；T24 最后 |
| **C AI 摘要** | T17–T18、T23 | 需配置 API Key；验证 1 次调用与 2 次分段调用 | T17/T18 可与批次 B 的纯函数任务并行；T23 必须在 T19 与 T18 之后 |
| **D PDF 进阶** | T25–T29 | 拆分生成 N 个新 PDF 且原文件仍在；页码产物是新文件 | T25/T26 并行；T27–T29 串行（共享 PdfViewer 与 handlers/index.ts） |
| **E CSV** | T30–T32 | 双向互转 + 中文 GBK 用例通过 | T30 可与批次 D 并行；T31/T32 串行（共享 handlers/index.ts） |
| **F 收尾** | T33–T34 | 全量命令 + 手工冒烟 | 串行，必须在 A–E 全部完成后 |

> **关键串行链**：`T19（分发器骨架）→ T20/T21/T22/T23/T27/T28/T31/T32（各执行器）→ T24/T29（查看器接入）`。所有执行器任务都修改同一个 `handlers/index.ts`，**必须串行提交**，否则会产生合并冲突。

---

## 批次 A：基础设施（P0-0）

### T1: G3 — 工具产物类型并入文件树可见性

**涉及文件：**
- 新建：`C:/Users/wanlite/.config/superpowers/worktrees/本地知识库/feat-file-tools-p0/src/shared/tool-file-kind.ts`
- 修改：`C:/Users/wanlite/.config/superpowers/worktrees/本地知识库/feat-file-tools-p0/src/shared/file-kind.ts:45-48`（基线行号，下同）
- 测试：`.../tests/file-kind.test.ts`（末尾追加）

**Step 1：写失败测试** — 在 `tests/file-kind.test.ts` 末尾追加：

```ts
import { isToolFile, isToolInputFile, isToolOutputFile } from '../src/shared/tool-file-kind'

it('工具产物类型并入文件树可见性（Q6）', () => {
  expect(isToolOutputFile('报告.csv')).toBe(true)
  expect(isToolOutputFile('报告.pdf')).toBe(true)
  expect(isToolOutputFile('报告.md')).toBe(false)
  expect(isToolInputFile('数据.csv')).toBe(true)
  expect(isToolInputFile('数据.xlsx')).toBe(false)
  expect(isToolFile('数据.CSV')).toBe(true)
  expect(isToolFile('图表.xlsx')).toBe(false)
  expect(isViewableFile('数据.csv')).toBe(true)
  expect(isViewableFile('自己放进来的.xlsx')).toBe(false)
  expect(isEditableFile('数据.csv')).toBe(false)
  expect(isDocumentFile('数据.csv')).toBe(false)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/file-kind.test.ts
```
预期：FAIL，`Failed to resolve import "../src/shared/tool-file-kind" from "tests/file-kind.test.ts"`。

**Step 3：写最小实现**

新建 `src/shared/tool-file-kind.ts`：

```ts
/** 工具产物 / 工具输入扩展名白名单；与「用户可编辑白名单」解耦（决策 Q6） */

/** 工具允许写出的扩展名。P0：md 走 createNote，csv/pdf 走 create-binary */
export const TOOL_OUTPUT_EXTS = ['.csv', '.pdf'] as const

/** 工具允许读取的扩展名。P0 只放开 csv；xlsx/图片/epub 均不开（Q6） */
export const TOOL_INPUT_EXTS = ['.csv'] as const

function extOf(rel: string): string {
  const lower = rel.toLowerCase()
  const slash = lower.lastIndexOf('/')
  const name = slash >= 0 ? lower.slice(slash + 1) : lower
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot) : ''
}

export function isToolOutputFile(rel: string): boolean {
  return (TOOL_OUTPUT_EXTS as readonly string[]).includes(extOf(rel))
}

export function isToolInputFile(rel: string): boolean {
  return (TOOL_INPUT_EXTS as readonly string[]).includes(extOf(rel))
}

/** 文件树可见的工具文件（产物 + P0 输入） */
export function isToolFile(rel: string): boolean {
  return isToolOutputFile(rel) || isToolInputFile(rel)
}
```

修改 `src/shared/file-kind.ts` 第 1 行后新增 import，并替换 `isViewableFile`：

```ts
import { isToolFile } from './tool-file-kind'

export function isViewableFile(rel: string): boolean {
  return isEditableFile(rel) || isDocumentFile(rel) || isToolFile(rel)
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/file-kind.test.ts && pnpm typecheck
```
预期：2 files / 8+1 tests PASS；typecheck 无错误。

**Step 5：提交**

```bash
git add src/shared/tool-file-kind.ts src/shared/file-kind.ts tests/file-kind.test.ts && git commit -m "feat(tools): 工具产物扩展名白名单并入文件树可见性"
```

---

### T2: Q2 — 单一重名避让函数 `nextFreeRel`

**涉及文件：**
- 新建：`.../src/shared/next-free-rel.ts`
- 测试：`.../tests/next-free-rel.test.ts`

**Step 1：写失败测试**

```ts
// tests/next-free-rel.test.ts
import { expect, it } from 'vitest'
import { nextFreeRel, parentDirOf, basenameOf, splitExt } from '../src/shared/next-free-rel'

it('重名时依次追加 -2 / -3', () => {
  const taken = new Set(['报告.md', '报告-2.md'])
  expect(nextFreeRel(taken, '资料', '报告', '.md')).toBe('资料/报告-3.md')
})

it('首名不冲突时保持原名，且大小写不敏感', () => {
  expect(nextFreeRel(new Set(['a.pdf']), '', '报告', '.pdf')).toBe('报告.pdf')
  expect(nextFreeRel(new Set(['报告.PDF']), '', '报告', '.pdf')).toBe('报告-2.pdf')
})

it('根目录不带前缀斜杠', () => {
  expect(nextFreeRel(new Set(), '', 'a', '.csv')).toBe('a.csv')
  expect(parentDirOf('资料/子/a.md')).toBe('资料/子')
  expect(parentDirOf('a.md')).toBe('')
  expect(basenameOf('资料/子/a.md')).toBe('a')
  expect(splitExt('报告.PDF')).toEqual({ stem: '报告', ext: '.pdf' })
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/next-free-rel.test.ts
```
预期：FAIL，`Failed to resolve import "../src/shared/next-free-rel"`。

**Step 3：写最小实现** — 新建 `src/shared/next-free-rel.ts`：

```ts
/** Q2：全项目唯一的产物命名函数，永不静默覆盖 */

export function parentDirOf(rel: string): string {
  const normalized = rel.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')
  const i = normalized.lastIndexOf('/')
  return i < 0 ? '' : normalized.slice(0, i)
}

export function basenameOf(rel: string): string {
  const normalized = rel.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  const i = normalized.lastIndexOf('/')
  return i < 0 ? normalized : normalized.slice(i + 1)
}

export function splitExt(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.')
  return dot > 0
    ? { stem: name.slice(0, dot), ext: name.slice(dot).toLowerCase() }
    : { stem: name, ext: '' }
}

/** taken 收全部已存在相对路径（小写）；dir 可为空表示库根 */
export function nextFreeRel(
  taken: ReadonlySet<string>,
  dir: string,
  stem: string,
  ext: string
): string {
  const join = (name: string): string => (dir ? `${dir}/${name}` : name)
  const first = `${stem}${ext}`
  if (!taken.has(join(first).toLowerCase())) return join(first)
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}-${n}${ext}`
    if (!taken.has(join(candidate).toLowerCase())) return join(candidate)
  }
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/next-free-rel.test.ts && pnpm typecheck
```
预期：3 tests PASS。

**Step 5：提交**

```bash
git add src/shared/next-free-rel.ts tests/next-free-rel.test.ts && git commit -m "feat(tools): 收敛产物命名到 nextFreeRel"
```

---

### T3: G4 — 修复「PDF/Word/PPT 删不掉」既有缺陷（回归测试）

**涉及文件：**
- 修改：`.../src/main/services/file-ops.ts:229-244`（文件分支断言）
- 测试：`.../tests/file-ops-archive.test.ts`（在 `describe('trashEntry 归档删除')` 内追加两个用例）

**Step 1：写失败测试** — 在 `tests/file-ops-archive.test.ts` 的 `describe('trashEntry 归档删除', ...)` 内追加：

```ts
  it('只读文档 PDF / Word / PPT 也能移入 .archive（G4 回归）', async () => {
    for (const name of ['报告.pdf', '方案.docx', '演示.pptx']) {
      seed(name, Buffer.from('%PDF-1.7 mock'))
      await trashEntry(root, name)
      expect(existsSync(path.join(root, name))).toBe(false)
      expect(existsSync(path.join(root, '.archive', name))).toBe(true)
    }
  })

  it('工具产物 .csv 也能删除；未知扩展名仍拒绝', async () => {
    seed('数据.csv', 'a,b\n1,2\n')
    await trashEntry(root, '数据.csv')
    expect(existsSync(path.join(root, '.archive', '数据.csv'))).toBe(true)
    seed('病毒.exe', 'x')
    await expect(trashEntry(root, '病毒.exe')).rejects.toThrow('只能删除')
  })
```

> 注意：`seed()` 的第二个参数当前类型为 `string = '# ...'`，Upload 的 `Buffer` 会导致 typecheck 报错。把 `seed` 签名改成 `content: string | Buffer = ...` 并把 `writeFileSync(abs, content, 'utf8')` 改成 `writeFileSync(abs, content)`。这是测试辅助函数的必要调整，不算生产改动。

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/file-ops-archive.test.ts
```
预期：2 个新用例 FAIL，报错 `只能删除 .md 笔记、.html 页面或文件夹`。**必须看到这条错误**，才证明复现了 G4。

**Step 3：写最小实现** — 修改 `src/main/services/file-ops.ts:240`：

```ts
  } else if (info.isFile()) {
    // G4：文件树对所有 isViewableFile 都显示「移入 .archive」，删除断言必须与之一致
    if (!isViewableFile(normalized)) throw new Error('只能删除笔记、页面、文档或工具产物')
    removedFiles = [normalized]
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/file-ops-archive.test.ts && pnpm typecheck
```
预期：5+2 tests PASS。

**Step 5：提交**

```bash
git add src/main/services/file-ops.ts tests/file-ops-archive.test.ts && git commit -m "fix(tools): 只读文档与工具产物可被移入 .archive（G4）"
```

---

### T4: G1 — 工具产物写盘服务 `createToolFile`

**涉及文件：**
- 修改：`.../src/main/services/file-ops.ts`（在 `createNote` 之后插入新函数；import 增加 `isToolOutputFile`）
- 测试：新建 `.../tests/tool-file-ops.test.ts`

**Step 1：写失败测试**

```ts
// tests/tool-file-ops.test.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] }
}))

import { createToolFile } from '../src/main/services/file-ops'

let workDir = ''
let root = ''
beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-tool-write-'))
  root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function toArrayBuffer(text: string): ArrayBuffer {
  const bytes = Buffer.from(text, 'utf8')
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

it('产物写入：新文件成功、内容正确；目录不存在则失败', async () => {
  await expect(createToolFile(root, '资料/结果.csv', toArrayBuffer('x'))).rejects.toThrow('文件夹不存在')
  mkdirSync(path.join(root, '资料'), { recursive: true })
  const result = await createToolFile(root, '资料/结果.csv', toArrayBuffer('a,b\n1,2\n'))
  expect(result.rel).toBe('资料/结果.csv')
  expect(readFileSync(path.join(root, '资料/结果.csv'), 'utf8')).toBe('a,b\n1,2\n')
})

it('产物写入：拒绝非白名单扩展名与保留目录', async () => {
  await expect(createToolFile(root, 'a.xlsx', toArrayBuffer('x'))).rejects.toThrow('只允许')
  await expect(createToolFile(root, 'plugins/a.csv', toArrayBuffer('x'))).rejects.toThrow('保留')
})

it('产物写入：同名文件拒绝覆盖（wx）', async () => {
  mkdirSync(path.join(root, '资料'), { recursive: true })
  await createToolFile(root, '资料/结果.csv', toArrayBuffer('first'))
  await expect(createToolFile(root, '资料/结果.csv', toArrayBuffer('second'))).rejects.toThrow('同名')
  expect(readFileSync(path.join(root, '资料/结果.csv'), 'utf8')).toBe('first')
})
```

> 第一个用例锁定既有 `createNote` 的语义（不自动 mkdir）；后续用例各自保证目录已存在。

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-file-ops.test.ts
```
预期：FAIL，`export 'createToolFile' was not found in '../src/main/services/file-ops'`。

**Step 3：写最小实现**

在 `src/main/services/file-ops.ts` 顶部 import 中加入 `isToolOutputFile`（从 `../../shared/tool-file-kind`），并在 `createNote` 结束（基线第 123 行 `}`）之后插入：

```ts
/** G1：工具产物写盘。只接受白名单扩展名，flag=wx 永不覆盖，不进全文索引 */
export async function createToolFile(
  root: string,
  rel: string,
  data: ArrayBuffer
): Promise<{ rel: string; mtime: number }> {
  const normalized = normalizeRel(rel)
  if (!normalized || !isToolOutputFile(normalized)) {
    throw new Error(`工具产物只允许写入 .csv / .pdf: ${rel}`)
  }
  assertNotReserved(normalized)
  const abs = resolveInsideVault(root, normalized)
  if (!(await isDirectory(path.dirname(abs)))) throw new Error('目标文件夹不存在')

  const bytes = new Uint8Array(data)
  vaultWatcher.markWriting(normalized)
  try {
    await writeFile(abs, bytes, { flag: 'wx' })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名产物已存在')
    throw err
  }
  vaultWatcher.noteSelfWrite(normalized, hashContent(Buffer.from(bytes).toString('base64')))
  broadcast(IPC.evtTreeChanged)
  return { rel: normalized, mtime: await fileMtime(abs) }
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-file-ops.test.ts && pnpm typecheck
```
预期：3 tests PASS。

**Step 5：提交**

```bash
git add src/main/services/file-ops.ts tests/tool-file-ops.test.ts && git commit -m "feat(tools): 新增工具产物写盘服务 createToolFile（G1）"
```

---

### T5: G7 — 破坏性操作前备份 `backupToArchive`

**涉及文件：**
- 修改：`.../src/main/services/file-ops.ts`（T4 之后）
- 测试：`.../tests/tool-backup.test.ts`（新建）

**Step 1：写失败测试**

```ts
// tests/tool-backup.test.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

import { backupToArchive } from '../src/main/services/file-ops'

let workDir = ''
let root = ''
beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-backup-'))
  root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function seed(rel: string, content: string): void {
  const abs = path.join(root, ...rel.split('/'))
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, content, 'utf8')
}

it('备份是复制而非移动：原文件仍在，.archive 内有带时间戳副本', async () => {
  seed('报告.pdf', '%PDF-original')
  const archived = await backupToArchive(root, '报告.pdf')
  expect(archived).not.toBeNull()
  expect(archived).toMatch(/^\.archive\/报告-\d{8}-\d{6}\.pdf$/)
  expect(readFileSync(path.join(root, '报告.pdf'), 'utf8')).toBe('%PDF-original')
  expect(readFileSync(path.join(root, archived!), 'utf8')).toBe('%PDF-original')
})

it('备份保留子目录结构；文件不存在返回 null；保留目录返回 null', async () => {
  seed('资料/子/方案.docx', 'word-content')
  const archived = await backupToArchive(root, '资料/子/方案.docx')
  expect(archived).toMatch(/^\.archive\/资料\/子\/方案-\d{8}-\d{6}\.docx$/)
  expect(await backupToArchive(root, '不存在.pdf')).toBeNull()
  expect(await backupToArchive(root, 'plugins/x.md')).toBeNull()
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-backup.test.ts
```
预期：FAIL，`export 'backupToArchive' was not found`。

**Step 3：写最小实现**

在 `src/main/services/file-ops.ts` 顶部把 `mkdir, rename as renamePath, stat, writeFile` 改为 `copyFile, mkdir, rename as renamePath, stat, writeFile`；在 T4 的函数之后插入：

```ts
/** G7：把原文件【复制】到 .archive 并追加时间戳；不移动原文件，供覆盖型编辑前调用 */
export async function backupToArchive(root: string, rel: string): Promise<string | null> {
  const normalized = normalizeRel(rel)
  if (!normalized || isReservedRel(normalized)) return null
  const abs = resolveInsideVault(root, normalized)
  try {
    if (!(await stat(abs)).isFile()) return null
  } catch {
    return null
  }

  const segments = normalized.split('/')
  const stamp = archiveStamp()
  const name = segments[segments.length - 1]
  const dot = name.lastIndexOf('.')
  const archived = dot > 0
    ? `${name.slice(0, dot)}-${stamp}${name.slice(dot)}`
    : `${name}-${stamp}`
  const parentDir = path.join(root, '.archive', ...segments.slice(0, -1))
  await mkdir(parentDir, { recursive: true })
  await copyFile(abs, path.join(parentDir, archived))
  return [...segments.slice(0, -1), archived].length > 0
    ? `.archive/${[...segments.slice(0, -1), archived].join('/')}`
    : null
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-backup.test.ts && pnpm typecheck
```
预期：2 tests PASS。

**Step 5：提交**

```bash
git add src/main/services/file-ops.ts tests/tool-backup.test.ts && git commit -m "feat(tools): 新增破坏性操作前备份 backupToArchive（G7）"
```

---

### T6: IPC 常量 + Api 接口 + preload 接线

**涉及文件：**
- 修改：`.../src/shared/ipc.ts`（`IPC` 对象 4 处、`Api` 接口 2 处）
- 修改：`.../src/preload/index.ts`（`api.file` 内 3 处、`api.ai` 内 1 处）
- 修改：`.../src/shared/types.ts`（`AiUsageKind` 末尾）
- 测试：新建 `.../tests/tool-ipc-contract.test.ts`

**Step 1：写失败测试**

```ts
// tests/tool-ipc-contract.test.ts
import { expect, it } from 'vitest'
import { IPC } from '../src/shared/ipc'

it('P0 工具新增 IPC 通道常量固定', () => {
  expect(IPC.fileCreateBinary).toBe('file:create-binary')
  expect(IPC.fileReadAny).toBe('file:read-any')
  expect(IPC.fileBackup).toBe('file:backup')
  expect(IPC.aiSummarizeDoc).toBe('ai:summarize-doc')
})

it('通道常量无重复', () => {
  const values = Object.values(IPC)
  expect(new Set(values).size).toBe(values.length)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-ipc-contract.test.ts
```
预期：FAIL，`Property 'fileCreateBinary' does not exist on type ...`（vitest esbuild 不报类型错，实际断言 `undefined !== 'file:create-binary'` 失败）。

**Step 3：写最小实现**

`src/shared/ipc.ts`：在 `fileReadBinary: 'file:read-binary',` 后加：

```ts
  fileCreateBinary: 'file:create-binary',
  fileReadAny: 'file:read-any',
  fileBackup: 'file:backup',
```

在 `aiSynthesize: 'ai:synthesize',` 后加：

```ts
  aiSummarizeDoc: 'ai:summarize-doc',
```

在 `Api.file` 内 `readBinary` 后加：

```ts
    createBinary(rel: string, data: ArrayBuffer): Promise<{ rel: string; mtime: number }>
    readAny(rel: string): Promise<BinaryFileContent>
    backup(rel: string): Promise<string | null>
```

在 `Api.ai` 内 `synthesize` 后加：

```ts
    summarizeDoc(request: DocSummaryRequest): Promise<DocSummaryResult>
```

并在 `src/shared/ipc.ts` 顶部类型 import 列表中加入 `DocSummaryRequest, DocSummaryResult`（这两个类型在 T22 才创建——为避免 T6 无法 typecheck，**本任务先只加 IPC 常量与 preload 的三个 file 方法，`api.ai.summarizeDoc` 与类型留到 T23 一并补**；T6 的测试只覆盖 4 个常量，其中 `aiSummarizeDoc` 常量现在加、类型引用现在不加）。

> 执行提示：T6 只做常量 + `Api.file` 三个方法 + preload 三个方法 + `AiUsageKind` 增加 `'doc-summary'`。`Api.ai.summarizeDoc` 在 T23 添加。

`src/preload/index.ts` 的 `file` 对象内 `readBinary` 后加：

```ts
    createBinary: (rel, data) => ipcRenderer.invoke(IPC.fileCreateBinary, rel, data),
    readAny: (rel) => ipcRenderer.invoke(IPC.fileReadAny, rel),
    backup: (rel) => ipcRenderer.invoke(IPC.fileBackup, rel),
```

`src/shared/types.ts` 的 `AiUsageKind` 联合末尾 `'ppt-outline'` 后加 `| 'doc-summary'`。

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-ipc-contract.test.ts && pnpm typecheck
```
预期：2 tests PASS。

**Step 5：提交**

```bash
git add src/shared/ipc.ts src/shared/types.ts src/preload/index.ts tests/tool-ipc-contract.test.ts && git commit -m "feat(tools): 注册产物写入/任意读取/备份 IPC 通道（G1/G2/G7）"
```

---

### T7: IPC handlers — `file:create-binary` / `file:read-any` / `file:backup`

**涉及文件：**
- 修改：`.../src/main/ipc/file.ts`（import 段 + `registerFileIpc` 末尾）
- 测试：新建 `.../tests/tool-file-ipc.test.ts`

**Step 1：写失败测试**

```ts
// tests/tool-file-ipc.test.ts
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown): void => {
      handlers.set(channel, fn)
    }
  },
  BrowserWindow: { getAllWindows: () => [] }
}))

import { IPC } from '../src/shared/ipc'
import { registerFileIpc } from '../src/main/ipc/file'
import { vaultService } from '../src/main/services/vault-service'

let workDir = ''
beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-file-ipc-'))
  const root = path.join(workDir, 'vault')
  mkdirSync(root, { recursive: true })
  handlers.clear()
  registerFileIpc()
  void vaultService.open(root)
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function ab(text: string): ArrayBuffer {
  const b = Buffer.from(text, 'utf8')
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

it('三个 handler 均已注册', () => {
  expect(handlers.has(IPC.fileCreateBinary)).toBe(true)
  expect(handlers.has(IPC.fileReadAny)).toBe(true)
  expect(handlers.has(IPC.fileBackup)).toBe(true)
})

it('create-binary 写入产物；read-any 读回同一内容', async () => {
  const created = (await handlers.get(IPC.fileCreateBinary)!({}, '结果.csv', ab('a,b\n1,2\n'))) as { rel: string }
  expect(created.rel).toBe('结果.csv')
  const read = (await handlers.get(IPC.fileReadAny)!({}, '结果.csv')) as { data: ArrayBuffer; size: number }
  expect(Buffer.from(read.data).toString('utf8')).toBe('a,b\n1,2\n')
})

it('read-any 拒绝未放开的类型；backup 返回归档路径', async () => {
  await expect(handlers.get(IPC.fileReadAny)!({}, '秘密.xlsx')).rejects.toThrow('不支持')
  const archived = await handlers.get(IPC.fileBackup)!({}, '结果.csv')
  // 文件不存在时返回 null
  expect(archived).toBeNull()
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-file-ipc.test.ts
```
预期：FAIL，第一个用例 `expected false to be true`（三个 handler 未注册）。

**Step 3：写最小实现**

`src/main/ipc/file.ts` 顶部 import 段：

```ts
import { isToolInputFile, isToolOutputFile } from '../../shared/tool-file-kind'
```
并把 `createNote` 的 import 块改成：

```ts
import {
  backupToArchive,
  createNote,
  createToolFile,
  makeDirectory,
  relocateFile,
  relocateImpact,
  trashEntry
} from '../services/file-ops'
```

在 `registerFileIpc()` 函数体内、`ipcMain.handle(IPC.fileWriteBinary, ...)` 之前插入：

```ts
  ipcMain.handle(
    IPC.fileCreateBinary,
    async (_event, rel: string, data: ArrayBuffer): Promise<{ rel: string; mtime: number }> => {
      if (!(data instanceof ArrayBuffer)) throw new Error('产物数据必须是 ArrayBuffer')
      return createToolFile(requireRoot(), rel, data)
    }
  )

  ipcMain.handle(
    IPC.fileReadAny,
    async (_event, rel: string): Promise<BinaryFileContent> => {
      if (!isToolInputFile(rel) && !isDocumentFile(rel)) {
        throw new Error(`不支持工具读取该文件: ${rel}`)
      }
      assertNotReserved(rel)
      const root = requireRoot()
      const abs = resolveInsideVault(root, rel)
      const buf = await readFile(abs)
      if (buf.byteLength > MAX_DOCUMENT_BYTES) {
        throw new Error(`文件超过 ${Math.round(MAX_DOCUMENT_BYTES / 1024 / 1024)}MB，无法读取`)
      }
      const data = new Uint8Array(buf.byteLength)
      data.set(buf)
      return { rel, data: data.buffer, mtime: await fileMtime(abs), size: buf.byteLength }
    }
  )

  ipcMain.handle(IPC.fileBackup, async (_event, rel: string): Promise<string | null> =>
    backupToArchive(requireRoot(), rel)
  )
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-file-ipc.test.ts && pnpm typecheck
```
预期：3 tests PASS。

**Step 5：提交**

```bash
git add src/main/ipc/file.ts tests/tool-file-ipc.test.ts && git commit -m "feat(tools): 注册产物写入/任意读取/备份 IPC handler"
```

---

### T8: G8 — 任务模型纯函数

**涉及文件：**
- 新建：`.../src/shared/tool-task.ts`
- 测试：`.../tests/tool-task.test.ts`

**Step 1：写失败测试**

```ts
// tests/tool-task.test.ts
import { expect, it } from 'vitest'
import {
  createTask,
  advanceTask,
  finishTask,
  failTask,
  cancelTask,
  runningCount,
  splitResults,
  type ToolTask
} from '../src/shared/tool-task'

it('任务生命周期：进行中 → 完成', () => {
  let task = createTask('t1', 'CSV 转表格', 3)
  expect(task.status).toBe('running')
  expect(runningCount([task])).toBe(1)
  task = advanceTask(task, ['a.md'], 1)
  expect(task.done).toBe(1)
  expect(task.outputs).toEqual(['a.md'])
  task = finishTask(task)
  expect(task.status).toBe('done')
  expect(runningCount([task])).toBe(0)
})

it('失败与部分失败：失败项单独列出，不污染产物清单', () => {
  let task = createTask('t2', '批量抽取', 2)
  task = advanceTask(task, ['ok.md'], 1)
  task = failTask(task, '坏文件.pdf', '未检测到文本层')
  expect(task.status).toBe('partial')
  expect(task.outputs).toEqual(['ok.md'])
  expect(task.failures).toEqual([{ label: '坏文件.pdf', reason: '未检测到文本层' }])
  const split = splitResults(task)
  expect(split.success).toHaveLength(1)
  expect(split.failure).toHaveLength(1)
})

it('取消后不可再推进', () => {
  const task = cancelTask(createTask('t3', '拆分', 5))
  expect(task.status).toBe('cancelled')
  expect(advanceTask(task, [], 1)).toBe(task)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-task.test.ts
```
预期：FAIL，`Failed to resolve import "../src/shared/tool-task"`。

**Step 3：写最小实现** — 新建 `src/shared/tool-task.ts`：

```ts
/** G8 任务中心的纯数据模型；UI 只负责渲染，不在这里碰 React */
export type ToolTaskStatus = 'running' | 'done' | 'partial' | 'failed' | 'cancelled'

export interface TaskFailure {
  label: string
  reason: string
}

export interface ToolTask {
  id: string
  title: string
  status: ToolTaskStatus
  done: number
  total: number
  outputs: string[]
  failures: TaskFailure[]
  hint: string
}

export function createTask(id: string, title: string, total: number): ToolTask {
  return { id, title, status: 'running', done: 0, total, outputs: [], failures: [], hint: '' }
}

export function advanceTask(task: ToolTask, outputs: string[], done: number): ToolTask {
  if (task.status !== 'running') return task
  return {
    ...task,
    done,
    outputs: [...task.outputs, ...outputs],
    status: done >= task.total ? 'done' : 'running'
  }
}

export function finishTask(task: ToolTask): ToolTask {
  if (task.status !== 'running') return task
  return { ...task, done: Math.max(task.done, task.total), status: 'done' }
}

export function failTask(task: ToolTask, label: string, reason: string): ToolTask {
  if (task.status !== 'running') return task
  const failures = [...task.failures, { label, reason }]
  return {
    ...task,
    failures,
    status: failures.length >= task.total ? 'failed' : 'partial'
  }
}

export function cancelTask(task: ToolTask): ToolTask {
  if (task.status !== 'running') return task
  return { ...task, status: 'cancelled', hint: '已取消' }
}

export function runningCount(tasks: readonly ToolTask[]): number {
  return tasks.filter((task) => task.status === 'running').length
}

export function splitResults(
  task: ToolTask
): { success: string[]; failure: TaskFailure[] } {
  return { success: [...task.outputs], failure: [...task.failures] }
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-task.test.ts && pnpm typecheck
```
预期：3 tests PASS。

**Step 5：提交**

```bash
git add src/shared/tool-task.ts tests/tool-task.test.ts && git commit -m "feat(tools): 任务中心纯数据模型（G8）"
```

---

### T9: §5.5 工具注册表

**涉及文件：**
- 新建：`.../src/shared/tool-registry.ts`
- 测试：`.../tests/tool-registry.test.ts`

**Step 1：写失败测试**

```ts
// tests/tool-registry.test.ts
import { expect, it } from 'vitest'
import {
  TOOL_REGISTRY,
  toolsForFile,
  toolsForEntry,
  getTool,
  type ToolId
} from '../src/shared/tool-registry'

it('三个入口按注册表渲染，且顶栏无新增按钮', () => {
  expect(toolsForFile('报告.pdf').map((t) => t.id)).toEqual([
    'pdf-to-note', 'doc-summary', 'pdf-split', 'pdf-add-page-numbers'
  ])
  expect(toolsForFile('方案.docx').map((t) => t.id)).toEqual(['word-to-note', 'doc-summary'])
  expect(toolsForFile('演示.pptx').map((t) => t.id)).toEqual(['ppt-to-note', 'doc-summary'])
  expect(toolsForFile('数据.csv').map((t) => t.id)).toEqual(['csv-to-md'])
  expect(toolsForFile('笔记.md').map((t) => t.id)).toEqual(['md-to-csv'])
  expect(toolsForFile('未知.exe')).toEqual([])
})

it('入口归属与 AI 开关声明正确（Q5）', () => {
  expect(toolsForEntry('viewer').every((t) => t.entry.includes('viewer'))).toBe(true)
  expect(toolsForEntry('context').length).toBeGreaterThan(0)
  expect(getTool('doc-summary')?.needsAi).toBe(true)
  expect(getTool('word-to-note')?.needsAi).toBe(false)
  expect(getTool('pdf-split')?.destructive).toBe(true)
  expect(TOOL_REGISTRY.every((t) => t.id !== 'topbar')).toBe(true)
})

it('注册表 id 唯一', () => {
  expect(new Set(TOOL_REGISTRY.map((t) => t.id)).size).toBe(TOOL_REGISTRY.length)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-registry.test.ts
```
预期：FAIL，`Failed to resolve import "../src/shared/tool-registry"`。

**Step 3：写最小实现** — 新建 `src/shared/tool-registry.ts`：

```ts
/** §5.5 工具注册表：三个 UI 入口都从这张表渲染，新增工具只加一条声明 */
export type ToolEntry = 'context' | 'viewer'
export type ToolGroup = 'convert' | 'extract' | 'export'

export interface ToolSpec {
  id: ToolId
  name: string
  /** 适用扩展名（小写，含点） */
  extensions: readonly string[]
  /** 出现的入口 */
  entry: readonly ToolEntry[]
  group: ToolGroup
  destructive: boolean
  needsAi: boolean
  /** 预估耗时档，供 UI 决定用轻提示还是任务中心 */
  duration: 'instant' | 'busy' | 'task'
  hint: string
}

export type ToolId =
  | 'word-to-note'
  | 'ppt-to-note'
  | 'pdf-to-note'
  | 'doc-summary'
  | 'pdf-split'
  | 'pdf-add-page-numbers'
  | 'csv-to-md'
  | 'md-to-csv'

export const TOOL_REGISTRY: readonly ToolSpec[] = [
  {
    id: 'word-to-note',
    name: '抽取正文为笔记',
    extensions: ['.docx'],
    entry: ['context', 'viewer'],
    group: 'extract',
    destructive: false,
    needsAi: false,
    duration: 'busy',
    hint: '经 mammoth 简化，图表 / SmartArt 会丢失'
  },
  {
    id: 'ppt-to-note',
    name: '抽取大纲为笔记',
    extensions: ['.pptx'],
    entry: ['context', 'viewer'],
    group: 'extract',
    destructive: false,
    needsAi: false,
    duration: 'busy',
    hint: '只取文字，图片 / 图表 / 动画不进笔记'
  },
  {
    id: 'pdf-to-note',
    name: '抽取正文为笔记（启发式）',
    extensions: ['.pdf'],
    entry: ['context'],
    group: 'extract',
    destructive: false,
    needsAi: false,
    duration: 'busy',
    hint: '启发式还原：标题层级 / 表格 / 多栏可能失真；扫描件无文本层'
  },
  {
    id: 'doc-summary',
    name: 'AI 摘要笔记',
    extensions: ['.pdf', '.docx', '.pptx'],
    entry: ['context'],
    group: 'extract',
    destructive: false,
    needsAi: true,
    duration: 'task',
    hint: '调用 DeepSeek，长文档分段多次调用并累计额度'
  },
  {
    id: 'pdf-split',
    name: '按页码范围拆分',
    extensions: ['.pdf'],
    entry: ['context', 'viewer'],
    group: 'convert',
    destructive: true,
    needsAi: false,
    duration: 'task',
    hint: '生成多个新 PDF，原文件保留'
  },
  {
    id: 'pdf-add-page-numbers',
    name: '添加页码',
    extensions: ['.pdf'],
    entry: ['context', 'viewer'],
    group: 'convert',
    destructive: true,
    needsAi: false,
    duration: 'busy',
    hint: '生成新 PDF，原文件保留；中文字体缺失时会提示'
  },
  {
    id: 'csv-to-md',
    name: '转为 Markdown 表格',
    extensions: ['.csv'],
    entry: ['context'],
    group: 'convert',
    destructive: false,
    needsAi: false,
    duration: 'instant',
    hint: '支持 UTF-8 / GBK 与 RFC 4180 引号规则'
  },
  {
    id: 'md-to-csv',
    name: '转为 CSV 表格',
    extensions: ['.md'],
    entry: ['context'],
    group: 'convert',
    destructive: false,
    needsAi: false,
    duration: 'instant',
    hint: '取笔记中第一张 Markdown 表格'
  }
]

export function getTool(id: ToolId): ToolSpec | undefined {
  return TOOL_REGISTRY.find((tool) => tool.id === id)
}

function matches(tool: ToolSpec, rel: string): boolean {
  const lower = rel.toLowerCase()
  return tool.extensions.some((ext) => lower.endsWith(ext))
}

export function toolsForFile(rel: string): ToolSpec[] {
  return TOOL_REGISTRY.filter((tool) => matches(tool, rel))
}

export function toolsForEntry(entry: ToolEntry): ToolSpec[] {
  return TOOL_REGISTRY.filter((tool) => tool.entry.includes(entry))
}

export const TOOL_GROUP_LABELS: Record<ToolGroup, string> = {
  convert: '转换',
  extract: '抽取',
  export: '导出'
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-registry.test.ts && pnpm typecheck
```
预期：3 tests PASS。

**Step 5：提交**

```bash
git add src/shared/tool-registry.ts tests/tool-registry.test.ts && git commit -m "feat(tools): 建立工具注册表，三入口改为表驱动"
```

---

### T10: G8 — 任务中心 UI（store + 浮层 + App 挂载）

**涉及文件：**
- 新建：`.../src/renderer/src/stores/taskStore.ts`
- 新建：`.../src/renderer/src/components/tasks/TaskCenter.tsx`
- 修改：`.../src/renderer/src/App.tsx:442`（`{info && <StatusBar />}` 之后挂载）
- 修改：`.../src/renderer/src/styles/app.css`（末尾追加样式）
- 测试：`.../tests/task-store.test.ts`（新建，测 store 的纯 state 迁移）

**Step 1：写失败测试**

```ts
// tests/task-store.test.ts
import { expect, it, vi } from 'vitest'

// taskStore 依赖 zustand 但不依赖 window，可在 node 下测
import { applyTaskEvent } from '../src/renderer/src/stores/taskStore'
import { createTask } from '../src/shared/tool-task'

it('store 事件迁移：注册任务、推进、取消、清理已完成', () => {
  let state = { tasks: [] as ReturnType<typeof createTask>[] }
  state = applyTaskEvent(state, { type: 'add', task: createTask('t1', '拆分', 2) })
  expect(state.tasks).toHaveLength(1)
  state = applyTaskEvent(state, { type: 'patch', id: 't1', patch: { done: 1 } })
  expect(state.tasks[0].done).toBe(1)
  state = applyTaskEvent(state, { type: 'cancel', id: 't1' })
  expect(state.tasks[0].status).toBe('cancelled')
  state = applyTaskEvent(state, { type: 'clearFinished' })
  expect(state.tasks).toHaveLength(0)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/task-store.test.ts
```
预期：FAIL，`export 'applyTaskEvent' was not found`。

**Step 3：写最小实现**

新建 `src/renderer/src/stores/taskStore.ts`：

```ts
import { create } from 'zustand'
import { cancelTask, runningCount, type ToolTask, type ToolTaskStatus } from '@shared/tool-task'

export type TaskEvent =
  | { type: 'add'; task: ToolTask }
  | { type: 'patch'; id: string; patch: Partial<ToolTask> }
  | { type: 'cancel'; id: string }
  | { type: 'clearFinished' }

export interface TaskState {
  tasks: ToolTask[]
  collapsed: boolean
  apply: (event: TaskEvent) => void
  toggleCollapsed: () => void
  activeCount: () => number
}

/** 纯迁移函数，便于单测；zustand 仅做薄封装 */
export function applyTaskEvent<S extends { tasks: ToolTask[] }>(state: S, event: TaskEvent): S {
  switch (event.type) {
    case 'add':
      return { ...state, tasks: [...state.tasks.slice(-19), event.task] }
    case 'patch':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === event.id ? { ...task, ...event.patch } : task
        )
      }
    case 'cancel':
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === event.id ? cancelTask(task) : task))
      }
    case 'clearFinished':
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.status === 'running')
      }
  }
}

let taskSeq = 0
export function nextTaskId(): string {
  taskSeq += 1
  return `task-${Date.now()}-${taskSeq}`
}

export const useTaskStore = create<TaskState>((set, get) => ({
  tasks: [],
  collapsed: true,
  apply: (event) => set((state) => applyTaskEvent(state, event)),
  toggleCollapsed: () => set((state) => ({ collapsed: !state.collapsed })),
  activeCount: () => runningCount(get().tasks)
}))
```

> `ToolTaskStatus` 在此文件未使用，`tsconfig` 开启 `noUnusedLocals`，因此**不要 import 它**（上面的实现已不含该 import）。

新建 `src/renderer/src/components/tasks/TaskCenter.tsx`：

```tsx
import { runningCount } from '@shared/tool-task'
import { isDocumentFile, isEditableFile } from '@shared/file-kind'
import { useTaskStore } from '../../stores/taskStore'
import { useDocStore } from '../../stores/docStore'

export function TaskCenter(): React.JSX.Element | null {
  const tasks = useTaskStore((s) => s.tasks)
  const collapsed = useTaskStore((s) => s.collapsed)
  const apply = useTaskStore((s) => s.apply)
  const toggleCollapsed = useTaskStore((s) => s.toggleCollapsed)
  if (tasks.length === 0) return null

  const active = runningCount(tasks)
  const done = tasks.filter((t) => t.status === 'done' || t.status === 'partial').length
  const open = (rel: string): void => {
    // .csv 产物不可预览，直接打开会走 file:read 断言失败；只在可预览类型上 openFile
    if (isEditableFile(rel) || isDocumentFile(rel)) void useDocStore.getState().openFile(rel)
  }

  return (
    <div className={`task-center${collapsed ? ' collapsed' : ''}`}>
      <div className="task-center-head" onClick={toggleCollapsed}>
        <span>任务中心</span>
        <span className="task-center-counts">
          {active > 0 ? `${active} 进行中` : `${done} 已完成`}
        </span>
        <span className="task-center-caret">{collapsed ? '▴' : '▾'}</span>
      </div>
      {!collapsed && (
        <div className="task-center-list">
          {tasks.map((task) => (
            <div className="task-center-item" key={task.id}>
              <div className="task-center-title">
                <span>{task.title}</span>
                <span className="task-center-status">{task.status}</span>
              </div>
              <div className="task-center-progress">
                <div
                  className="task-center-bar"
                  style={{ width: `${task.total > 0 ? Math.min(100, (task.done / task.total) * 100) : 100}%` }}
                />
                <span>{task.done}/{task.total}</span>
              </div>
              {task.hint && <div className="task-center-hint">{task.hint}</div>}
              {task.outputs.length > 0 && (
                <div className="task-center-outputs">
                  {task.outputs.map((rel) => (
                    <button key={rel} onClick={() => open(rel)} title={rel}>{rel.split('/').pop()}</button>
                  ))}
                </div>
              )}
              {task.failures.length > 0 && (
                <div className="task-center-failures">
                  {task.failures.map((f) => (
                    <div key={f.label} title={f.reason}>
                      {f.label}：{f.reason}
                    </div>
                  ))}
                </div>
              )}
              <div className="task-center-actions">
                {task.status === 'running' && (
                  <button onClick={() => apply({ type: 'cancel', id: task.id })}>取消</button>
                )}
              </div>
            </div>
          ))}
          <div className="task-center-foot">
            <button onClick={() => apply({ type: 'clearFinished' })}>清除已完成</button>
          </div>
        </div>
      )}
    </div>
  )
}
```

修改 `src/renderer/src/App.tsx`：顶部 import 区加 `import { TaskCenter } from './components/tasks/TaskCenter'`，并把第 442 行：

```tsx
      {info && <StatusBar />}
      改成：
      {info && <StatusBar />}
      {info && <TaskCenter />}
```

在 `src/renderer/src/styles/app.css` 末尾追加：

```css
/* 任务中心（G8）：右下角常驻可折叠浮层，不占顶栏 */
.task-center {
  position: fixed;
  right: 18px;
  bottom: 46px;
  z-index: 70;
  width: 320px;
  max-height: 45vh;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--panel);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
  overflow: hidden;
}
.task-center.collapsed { width: 190px; }
.task-center-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 600;
  border-bottom: 1px solid var(--border);
}
.task-center-counts { margin-left: auto; color: var(--muted); font-weight: 400; font-size: 11.5px; }
.task-center-caret { color: var(--muted); font-size: 10px; }
.task-center-list { overflow-y: auto; padding: 6px 10px 10px; }
.task-center-item { padding: 8px 0; border-bottom: 1px solid var(--border); }
.task-center-item:last-child { border-bottom: none; }
.task-center-title { display: flex; justify-content: space-between; font-size: 12px; }
.task-center-status { color: var(--muted); font-size: 11px; }
.task-center-progress { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 11px; color: var(--muted); }
.task-center-progress > div {
  flex: 1; height: 5px; border-radius: 3px; background: var(--border); overflow: hidden;
}
.task-center-bar { height: 100%; background: var(--accent); }
.task-center-hint { margin-top: 5px; font-size: 11px; color: var(--muted); }
.task-center-outputs { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.task-center-outputs button {
  border: none; background: var(--hover, transparent); color: var(--accent);
  font-size: 11px; cursor: pointer; padding: 2px 5px; border-radius: 4px;
}
.task-center-failures { margin-top: 5px; font-size: 11px; color: var(--danger); }
.task-center-actions { margin-top: 5px; text-align: right; }
.task-center-actions button, .task-center-foot button {
  border: 1px solid var(--border); background: var(--panel); color: var(--text);
  font-size: 11px; padding: 2px 8px; border-radius: 4px; cursor: pointer;
}
.task-center-foot { padding-top: 8px; text-align: right; }
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/task-store.test.ts && pnpm typecheck && pnpm build
```
预期：1 test PASS；typecheck 通过；build 成功。

**Step 5：提交**

```bash
git add src/renderer/src/stores/taskStore.ts src/renderer/src/components/tasks/TaskCenter.tsx src/renderer/src/App.tsx src/renderer/src/styles/app.css tests/task-store.test.ts && git commit -m "feat(tools): 任务中心浮层与 store（G8）"
```

---

### ✅ 批次 A 检查点

```bash
pnpm vitest run && pnpm typecheck && pnpm build
```
预期：56 文件 / 363 用例全绿（48 基线 + 8 新增测试文件），typecheck 通过，build 成功。

手动：打开任一知识库 → 文件树应显示 `.csv`（若有）→ 右键 PDF →「移入 .archive」应成功而非报错。**顶栏控件数量保持 9 个不变。**

---

## 批次 B：文档 → md 笔记（P0-1）

### T11: A2 核心 — HTML → Markdown 纯函数

**涉及文件：**
- 新建：`.../src/shared/html-to-md.ts`
- 测试：`.../tests/html-to-md.test.ts`

**Step 1：写失败测试**

```ts
// tests/html-to-md.test.ts
import { expect, it } from 'vitest'
import { htmlToMarkdown } from '../src/shared/html-to-md'

it('标题 / 段落 / 列表 / 表格 / 加粗 / 转义', () => {
  const html = [
    '<h1>文档标题</h1>',
    '<p>这是<strong>重要</strong>一段。</p>',
    '<ul><li>第一项</li><li>第二项</li></ul>',
    '<table><thead><tr><th>列 A</th><th>列 B</th></tr></thead>',
    '<tbody><tr><td>x|y</td><td>2</td></tr></tbody></table>',
    '<p><img src="media/img1.png" alt="图示" /></p>'
  ].join('')
  const md = htmlToMarkdown(html)
  expect(md).toContain('# 文档标题')
  expect(md).toContain('这是**重要**一段。')
  expect(md).toContain('- 第一项')
  expect(md).toContain('| 列 A | 列 B |')
  expect(md).toContain('x\\|y')
  expect(md).toContain('![图示](media/img1.png)')
})

it('空输入返回空串；忽略 script/style', () => {
  expect(htmlToMarkdown('')).toBe('')
  expect(htmlToMarkdown('<script>alert(1)</script><style>a{}</style><p>正文</p>')).toBe('正文')
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/html-to-md.test.ts
```
预期：FAIL，`Failed to resolve import "../src/shared/html-to-md"`。

**Step 3：写最小实现** — 新建 `src/shared/html-to-md.ts`：

```ts
/** A2：mammoth 输出的 HTML 子集 → Markdown。零依赖，node 与浏览器均可跑 */

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function inline(text: string): string {
  return decodeEntities(text)
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '**$1**')
    .replace(/<b>([\s\S]*?)<\/b>/gi, '**$1**')
    .replace(/<em>([\s\S]*?)<\/em>/gi, '*$1*')
    .replace(/<i>([\s\S]*?)<\/i>/gi, '*$1*')
    .replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<br\s*\/?>/gi, '  \n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

function cell(text: string): string {
  return inline(text).replace(/\|/g, '\\|').replace(/\n/g, '<br>')
}

function tableToMd(inner: string): string {
  const rows = [...inner.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => cell(c[1]))
  )
  if (rows.length === 0) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const pad = (row: string[]): string[] => [...row, ...Array(width - row.length).fill('')]
  const head = pad(rows[0])
  const lines = [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.slice(1).map((row) => `| ${pad(row).join(' | ')} |`)
  ]
  return lines.join('\n')
}

export function htmlToMarkdown(html: string): string {
  const clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  if (!clean.trim()) return ''

  let text = clean.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_m, inner: string) =>
    `\n\n${tableToMd(inner)}\n\n`
  )
  text = text.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) =>
    `\n\n${'#'.repeat(Number(level))} ${inline(inner)}\n\n`
  )
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner: string) => `\n- ${inline(inner)}`)
  text = text.replace(/<\/?(ul|ol)[^>]*>/gi, '\n')
  text = text.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) =>
    `\n\n${inline(inner)}\n\n`
  )
  text = text.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, inner: string) => `\n\n${inline(inner)}\n\n`)
  text = text.replace(/<img[^>]*src="([^"]*)"[^>]*alt="([^"]*)"[^>]*>/gi, '![$2]($1)')
  text = text.replace(/<img[^>]*alt="([^"]*)"[^>]*src="([^"]*)"[^>]*>/gi, '![$1]($2)')
  text = text.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n')
  return text.trim()
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/html-to-md.test.ts && pnpm typecheck
```
预期：2 tests PASS。

**Step 5：提交**

```bash
git add src/shared/html-to-md.ts tests/html-to-md.test.ts && git commit -m "feat(tools): HTML 转 Markdown 纯函数（A2 核心）"
```

---

### T12: Q4 — 抽取笔记统一模板包装 `buildDocNote`

**涉及文件：**
- 新建：`.../src/shared/doc-note.ts`
- 测试：`.../tests/doc-note.test.ts`

**Step 1：写失败测试**

```ts
// tests/doc-note.test.ts
import { expect, it } from 'vitest'
import { buildDocNote } from '../src/shared/doc-note'
import { hasNoteTemplateHead } from '../src/shared/note-template'

it('抽取笔记套模板头，标题取正文首个 H1，正文保留', () => {
  const md = buildDocNote({
    stem: '报告',
    sourceRel: '资料/报告.pdf',
    body: '# 年度报告\n\n正文第一段\n',
    tool: 'PDF 抽取正文',
    toolKind: 'pdf',
    date: '2026-12-13'
  })
  expect(hasNoteTemplateHead(md)).toBe(true)
  expect(md.split('\n')[0]).toBe('# 【报告】年度报告')
  expect(md).toContain('来源：资料/报告.pdf')
  expect(md).toContain('正文第一段')
  expect(md).toContain('#pdf抽取')
})

it('无标题时标题只有书名号；启发式折扣写进备注', () => {
  const md = buildDocNote({
    stem: '扫描件',
    sourceRel: '扫描件.pdf',
    body: '第一段\n',
    tool: 'PDF 抽取正文',
    toolKind: 'pdf',
    date: '2026-12-13',
    caveat: '启发式还原，标题层级 / 表格 / 多栏可能失真'
  })
  expect(md.split('\n')[0]).toBe('# 【扫描件】')
  expect(md).toContain('启发式还原')
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/doc-note.test.ts
```
预期：FAIL，`Failed to resolve import "../src/shared/doc-note"`。

**Step 3：写最小实现** — 新建 `src/shared/doc-note.ts`：

```ts
/** Q4：所有抽取/AI 笔记统一套 buildNoteTemplate */
import { buildNoteTemplate } from './note-template'

export interface DocNoteInput {
  stem: string
  sourceRel: string
  body: string
  tool: string
  toolKind: 'pdf' | 'word' | 'ppt' | 'csv' | 'ai'
  date: string
  caveat?: string
}

function firstHeading(body: string): string {
  for (const line of body.split(/\r?\n/)) {
    const match = /^#{1,6}\s+(.+)$/.exec(line.trim())
    if (match) return match[1].trim().slice(0, 60)
  }
  return ''
}

export function buildDocNote(input: DocNoteInput): string {
  const conclusion = firstHeading(input.body)
  const remark = [input.caveat ?? '', `由「${input.tool}」从 ${input.sourceRel} 生成`]
    .filter(Boolean)
    .join('；')
  return buildNoteTemplate({
    name: input.stem,
    conclusion,
    remark,
    intro: '',
    tags: ['文档笔记', `${input.toolKind}抽取`],
    source: input.sourceRel,
    date: input.date,
    body: input.body.trim()
  })
}
```

> 说明：`toolKind` 传入的是小写 `'pdf'`，`buildNoteTemplate` 会原样加上 `#`，所以标签为 `#pdf抽取`。

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/doc-note.test.ts && pnpm typecheck
```
预期：2 tests PASS。

**Step 5：提交**

```bash
git add src/shared/doc-note.ts tests/doc-note.test.ts && git commit -m "feat(tools): 抽取笔记统一模板包装（Q4）"
```

---

### T13: A2 — mammoth 双路径提取 `docxToHtml`

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/docx-extract.ts`
- 测试：`.../tests/docx-extract.test.ts`

**Step 1：写失败测试**

```ts
// tests/docx-extract.test.ts
import { expect, it } from 'vitest'
import JSZip from 'jszip'
import { docxToHtml } from '../src/renderer/src/lib/tools/docx-extract'

async function makeDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  )
  zip.file(
    'word/document.xml',
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>标题一</w:t></w:r></w:p><w:p><w:r><w:t>正文段落</w:t></w:r></w:p></w:body></w:document>'
  )
  return zip.generateAsync({ type: 'arraybuffer' })
}

it('mammoth 在 node/vitest 下用 buffer 选项提取 HTML', async () => {
  const html = await docxToHtml(await makeDocx())
  expect(html).toContain('标题一')
  expect(html).toContain('正文段落')
  expect(html).toContain('<h1>')
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/docx-extract.test.ts
```
预期：FAIL，`Failed to resolve import "../src/renderer/src/lib/tools/docx-extract"`。

**Step 3：写最小实现** — 新建 `src/renderer/src/lib/tools/docx-extract.ts`：

```ts
/** A2：mammoth 提取。node（vitest）需要 { buffer }，浏览器（nodeIntegration=false）需要 { arrayBuffer } */
import mammoth from 'mammoth'

export async function docxToHtml(data: ArrayBuffer): Promise<string> {
  const options =
    typeof Buffer !== 'undefined'
      ? ({ buffer: Buffer.from(data) } as Parameters<typeof mammoth.convertToHtml>[0])
      : ({ arrayBuffer: data } as Parameters<typeof mammoth.convertToHtml>[0])
  const result = await mammoth.convertToHtml(options)
  return result.value
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/docx-extract.test.ts && pnpm typecheck
```
预期：1 test PASS。

**Step 5：提交**

```bash
git add src/renderer/src/lib/tools/docx-extract.ts tests/docx-extract.test.ts && git commit -m "feat(tools): Word 文档 HTML 提取双路径封装（A2）"
```

---

### T14: A3 — 把 `parsePptx` 从 PptViewer 抽到共享 lib（纯重构）

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/ppt-extract.ts`
- 修改：`.../src/renderer/src/components/documents/PptViewer.tsx:10-61`（删除内部定义，改为 import）
- 测试：`.../tests/ppt-extract.test.ts`

**Step 1：写失败测试**

```ts
// tests/ppt-extract.test.ts
import { expect, it } from 'vitest'
import JSZip from 'jszip'
import { parsePptx, slidesToMarkdown } from '../src/renderer/src/lib/tools/ppt-extract'

async function makePptx(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  const slide = (title: string, lines: string[]): string =>
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>` +
    [title, ...lines]
      .map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`)
      .join('') +
    `</p:spTree></p:cSld></p:sld>`
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  zip.file('ppt/slides/slide1.xml', slide('第一页标题', ['要点 A', '要点 B']))
  zip.file('ppt/slides/slide2.xml', slide('第二页', ['内容 C']))
  zip.file('ppt/slides/slide10.xml', slide('第十页', ['内容 J']))
  return zip.generateAsync({ type: 'arraybuffer' })
}

it('按数字顺序解析幻灯片，不按文件名字典序', async () => {
  const slides = await parsePptx(await makePptx())
  expect(slides.map((s) => s.index)).toEqual([1, 2, 3])
  expect(slides[0].title).toBe('第一页标题')
  expect(slides[0].lines).toEqual(['要点 A', '要点 B'])
})

it('输出「## 第 N 页」+ 要点列表', async () => {
  const md = slidesToMarkdown(await parsePptx(await makePptx()))
  expect(md).toContain('## 第 1 页 第一页标题')
  expect(md).toContain('- 要点 A')
  expect(md).toContain('## 第 3 页 第十页')
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/ppt-extract.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现** — 新建 `src/renderer/src/lib/tools/ppt-extract.ts`：

```ts
/** A3：PPTX 文本提取（复用 PptViewer 已验证的 JSZip + a:t 解析） */
import JSZip from 'jszip'

export interface Slide {
  index: number
  title: string
  lines: string[]
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function parseSlideXml(xml: string): string[] {
  const paragraphs = xml.split(/<a:p[\s>]/).slice(1)
  const lines: string[] = []
  for (const para of paragraphs) {
    const texts = Array.from(para.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g))
      .map((m) => decodeXml(m[1]))
      .join('')
      .trim()
    if (texts) lines.push(texts)
  }
  return lines
}

function slideIndex(name: string): number {
  const match = name.match(/slide(\d+)\.xml$/i)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

export async function parsePptx(data: ArrayBuffer): Promise<Slide[]> {
  const zip = await JSZip.loadAsync(data.slice(0))
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => slideIndex(a) - slideIndex(b))
  const slides: Slide[] = []
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.file(slideFiles[i])!.async('string')
    const lines = parseSlideXml(xml)
    slides.push({
      index: i + 1,
      title: lines[0] ?? `幻灯片 ${i + 1}`,
      lines: lines.slice(lines[0] ? 1 : 0)
    })
  }
  return slides
}

export function slidesToMarkdown(slides: readonly Slide[]): string {
  const parts: string[] = []
  for (const slide of slides) {
    parts.push(`## 第 ${slide.index} 页 ${slide.title}`)
    for (const line of slide.lines) parts.push(`- ${line}`)
    parts.push('')
  }
  return parts.join('\n').trim()
}
```

修改 `src/renderer/src/components/documents/PptViewer.tsx`：删除第 10–61 行（`interface Slide` 到 `parsePptx` 结束），改为在 import 段加：

```ts
import { parsePptx, type Slide } from '../../lib/tools/ppt-extract'
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/ppt-extract.test.ts && pnpm typecheck && pnpm build
```
预期：2 tests PASS；typecheck 通过（PptViewer 仍用 `Slide` 类型）；build 成功。

**Step 5：提交**

```bash
git add src/renderer/src/lib/tools/ppt-extract.ts src/renderer/src/components/documents/PptViewer.tsx tests/ppt-extract.test.ts && git commit -m "refactor(tools): 抽取 parsePptx 供查看器与工具共用（A3）"
```

---

### T15: A1 — PDF 文本启发式排版纯函数

**涉及文件：**
- 新建：`.../src/shared/pdf-text-layout.ts`
- 测试：`.../tests/pdf-text-layout.test.ts`

**Step 1：写失败测试**

```ts
// tests/pdf-text-layout.test.ts
import { expect, it } from 'vitest'
import {
  looksLikeScan,
  pageItemsToMarkdown,
  pdfPagesToMarkdown,
  type PdfTextItem
} from '../src/shared/pdf-text-layout'

const item = (str: string, x: number, y: number, fontSize = 12): PdfTextItem =>
  ({ str, x, y, fontSize })

it('字号显著大于正文的行识别为标题；同行按 x 排序', () => {
  const md = pageItemsToMarkdown({
    pageNumber: 1,
    items: [
      item('正文', 50, 700),
      item('年度报告', 50, 780, 24),
      item('第二列', 300, 700)
    ]
  })
  expect(md).toContain('## 年度报告')
  expect(md.indexOf('年度报告')).toBeLessThan(md.indexOf('正文'))
  expect(md).toContain('正文 第二列')
})

it('扫描件（无文本层）返回空串并给出提示', () => {
  expect(looksLikeScan([{ pageNumber: 1, items: [item('   ', 0, 0)] }])).toBe(true)
  expect(pdfPagesToMarkdown([{ pageNumber: 1, items: [item('   ', 0, 0)] }])).toContain('未检测到文本层')
})

it('多页输出带页码注释，不丢正文', () => {
  const md = pdfPagesToMarkdown([
    { pageNumber: 1, items: [item('第一页正文', 50, 700)] },
    { pageNumber: 2, items: [item('第二页正文', 50, 700)] }
  ])
  expect(md).toContain('<!-- 第 1 页 -->')
  expect(md).toContain('<!-- 第 2 页 -->')
  expect(md).toContain('第二页正文')
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/pdf-text-layout.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现** — 新建 `src/shared/pdf-text-layout.ts`：

```ts
/** A1：pdfjs 文本项 → Markdown 的启发式排版（非版面解析，需对用户标注折扣） */
export interface PdfTextItem {
  str: string
  x: number
  y: number
  fontSize: number
}

export interface PdfTextPage {
  pageNumber: number
  items: PdfTextItem[]
}

const LINE_TOLERANCE = 4

export function looksLikeScan(pages: readonly PdfTextPage[]): boolean {
  return pages.every((page) => page.items.every((item) => !item.str.trim()))
}

function median(values: number[]): number {
  if (values.length === 0) return 12
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

export function pageItemsToMarkdown(page: PdfTextPage): string {
  const useful = page.items.filter((item) => item.str.trim())
  if (useful.length === 0) return ''
  const base = median(useful.map((item) => item.fontSize))
  const sorted = [...useful].sort((a, b) =>
    Math.abs(b.y - a.y) <= LINE_TOLERANCE ? a.x - b.x : b.y - a.y
  )
  const lines: PdfTextItem[][] = []
  for (const item of sorted) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last[0].y - item.y) <= LINE_TOLERANCE) last.push(item)
    else lines.push([item])
  }

  const out: string[] = []
  for (const line of lines) {
    const ordered = [...line].sort((a, b) => a.x - b.x)
    const size = Math.max(...ordered.map((item) => item.fontSize))
    const text = ordered
      .map((item) => item.str)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text) continue
    const indent = ordered[0].x > 80 ? '  ' : ''
    if (size >= base * 1.4 && text.length <= 80) out.push(`## ${text}`, '')
    else if (/^[-•·*]\s*/.test(text)) out.push(`${indent}- ${text.replace(/^[-•·*]\s*/, '')}`)
    else out.push(`${indent}${text}`)
  }
  return out.join('\n').trim()
}

export function pdfPagesToMarkdown(pages: readonly PdfTextPage[]): string {
  if (looksLikeScan(pages)) {
    return '> 未检测到文本层，该 PDF 可能是扫描件。本期不支持 OCR，请更换有文本层的来源。'
  }
  const blocks: string[] = []
  for (const page of pages) {
    const body = pageItemsToMarkdown(page)
    if (body) blocks.push(`<!-- 第 ${page.pageNumber} 页 -->\n\n${body}`)
  }
  return blocks.join('\n\n')
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/pdf-text-layout.test.ts && pnpm typecheck
```
预期：3 tests PASS。

**Step 5：提交**

```bash
git add src/shared/pdf-text-layout.ts tests/pdf-text-layout.test.ts && git commit -m "feat(tools): PDF 文本启发式排版纯函数（A1）"
```

---

### T16: A1 — pdfjs 取文（renderer，带 worker 配置）

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/pdf-extract.ts`
- 新建：`.../tests/stubs/worker-url.ts`（内容为 `export default ''`，仅测试用）
- 修改：`.../vitest.config.ts`（alias 增加一条正则）
- 测试：`.../tests/pdf-extract.test.ts`

**Step 1：写失败测试**

```ts
// tests/pdf-extract.test.ts
import { expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { extractPdfPages } from '../src/renderer/src/lib/tools/pdf-extract'

it('从真实 PDF 取回每页文本项', async () => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([595, 842])
  page.drawText('Chapter One', { x: 50, y: 780, size: 24, font })
  page.drawText('Body text', { x: 50, y: 740, size: 12, font })
  const bytes = await doc.save()
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const pages = await extractPdfPages(ab)
  expect(pages).toHaveLength(1)
  expect(pages[0].items.some((i) => i.str.includes('Chapter One'))).toBe(true)
  expect(pages[0].items.some((i) => i.str.includes('Body text'))).toBe(true)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/pdf-extract.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现** — 新建 `src/renderer/src/lib/tools/pdf-extract.ts`：

```ts
/** A1：pdfjs 取文。浏览器走 pdfjs-dist 主入口 + worker（与 PdfViewer 一致） */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfTextPage } from '@shared/pdf-text-layout'

GlobalWorkerOptions.workerSrc = workerUrl

interface TextLike {
  str: string
  transform: number[]
  height?: number
}

export async function extractPdfPages(data: ArrayBuffer): Promise<PdfTextPage[]> {
  const task = getDocument({ data: data.slice(0), isEvalSupported: false })
  const pdf = await task.promise
  const pages: PdfTextPage[] = []
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      const items = content.items
        .filter((raw): raw is TextLike => typeof (raw as TextLike).str === 'string')
        .map((raw) => ({
          str: raw.str,
          x: Number(raw.transform[4]) || 0,
          y: Number(raw.transform[5]) || 0,
          fontSize: Math.abs(Number(raw.transform[3])) || raw.height || 12
        }))
      pages.push({ pageNumber: n, items })
    }
  } finally {
    await task.destroy()
  }
  return pages
}
```

> **vitest 无法原生解析 `?url` 后缀**。在 `vitest.config.ts` 的 `resolve.alias` 里加一条（用对象形式，避免部分匹配踩到主入口）：
>
> ```ts
> resolve: {
>   alias: {
>     '@shared': resolve('src/shared'),
>     'pdfjs-dist/build/pdf.worker.min.mjs?url': resolve('tests/stubs/worker-url.ts')
>   }
> }
> ```
>
> 新建 `tests/stubs/worker-url.ts` 内容为 `export default ''`。这是**测试配置改动**，不影响浏览器构建（浏览器仍由 electron-vite 处理 `?url`）。

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/pdf-extract.test.ts && pnpm typecheck && pnpm build
```
预期：1 test PASS（可能有 pdfjs 的 `standardFontDataUrl` stderr 警告，可忽略）；build 成功。

**Step 5：提交**

```bash
git add src/renderer/src/lib/tools/pdf-extract.ts tests/stubs/worker-url.ts vitest.config.ts tests/pdf-extract.test.ts && git commit -m "feat(tools): pdfjs 取文适配器（A1）"
```

---

### T17: A5 — AI 摘要结构化解析与模板（纯函数）

**涉及文件：**
- 新建：`.../src/shared/doc-summary.ts`
- 测试：`.../tests/doc-summary.test.ts`

**Step 1：写失败测试**

```ts
// tests/doc-summary.test.ts
import { expect, it } from 'vitest'
import { parseAiSummary, summaryToMarkdown, chunkText } from '../src/shared/doc-summary'

it('解析 DeepSeek json_object 输出并生成四段式 md', () => {
  const raw = JSON.stringify({
    conclusion: '核心结论',
    points: ['要点一', '要点二'],
    terms: [{ term: '术语', meaning: '含义' }],
    questions: ['待解决问题？']
  })
  const md = summaryToMarkdown(parseAiSummary(raw))
  expect(md).toContain('## 核心结论')
  expect(md).toContain('- 要点一')
  expect(md).toContain('| 术语 | 含义 |')
  expect(md).toContain('- 待解决问题？')
})

it('非法 JSON 抛人话错误；长文本按上限切片', () => {
  expect(() => parseAiSummary('not json')).toThrow('JSON')
  expect(chunkText('abcdef', 2)).toEqual(['ab', 'cd', 'ef'])
  expect(chunkText('', 2)).toEqual([])
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/doc-summary.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现** — 新建 `src/shared/doc-summary.ts`：

```ts
/** A5：AI 摘要结构化输出解析与 Markdown 生成（纯函数） */
export interface AiSummary {
  conclusion: string
  points: string[]
  terms: Array<{ term: string; meaning: string }>
  questions: string[]
}

const asString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''
const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(asString).filter(Boolean) : []

export function parseAiSummary(raw: string): AiSummary {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('AI 返回内容不是有效 JSON，请重试')
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('AI 返回的 JSON 解析失败，请重试')
  }
  const record = (parsed ?? {}) as Record<string, unknown>
  const terms = Array.isArray(record.terms)
    ? record.terms
        .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
        .map((t) => ({ term: asString(t.term), meaning: asString(t.meaning) }))
        .filter((t) => t.term)
    : []
  return {
    conclusion: asString(record.conclusion),
    points: asStrings(record.points),
    terms,
    questions: asStrings(record.questions)
  }
}

export function summaryToMarkdown(summary: AiSummary): string {
  const lines: string[] = ['## 核心结论', summary.conclusion || '（AI 未给出结论）', '']
  lines.push('## 关键要点')
  for (const point of summary.points) lines.push(`- ${point}`)
  if (summary.points.length === 0) lines.push('- （无）')
  lines.push('', '## 术语表')
  if (summary.terms.length > 0) {
    lines.push('| 术语 | 含义 |', '| --- | --- |')
    for (const term of summary.terms) lines.push(`| ${term.term} | ${term.meaning} |`)
  } else {
    lines.push('（无）')
  }
  lines.push('', '## 待解决问题')
  for (const question of summary.questions) lines.push(`- ${question}`)
  if (summary.questions.length === 0) lines.push('- （无）')
  return lines.join('\n')
}

export function chunkText(text: string, maxChars: number): string[] {
  const size = Math.max(1, Math.floor(maxChars))
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks
}
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/doc-summary.test.ts && pnpm typecheck
```
预期：2 tests PASS。

**Step 5：提交**

```bash
git add src/shared/doc-summary.ts tests/doc-summary.test.ts && git commit -m "feat(tools): AI 摘要结构化解析（A5）"
```

---

### T18: A5 — 主进程摘要服务 + IPC

**涉及文件：**
- 新建：`.../src/main/services/doc-summary-service.ts`
- 修改：`.../src/shared/types.ts`（新增 `DocSummaryRequest` / `DocSummaryResult`）
- 修改：`.../src/shared/ipc.ts`（`Api.ai` 加 `summarizeDoc`）
- 修改：`.../src/preload/index.ts`（`api.ai` 加 `summarizeDoc`）
- 修改：`.../src/main/ipc/ai.ts`（import + handler）
- 测试：`.../tests/doc-summary-service.test.ts`

**Step 1：写失败测试**

```ts
// tests/doc-summary-service.test.ts
import { expect, it, vi } from 'vitest'
import { summarizeDocument } from '../src/main/services/doc-summary-service'

it('长文本分段调用，并汇总调用次数', async () => {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify({ conclusion: '结论', points: ['P'], terms: [], questions: [] }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 }
    })
  }))
  vi.stubGlobal('fetch', fetchMock)
  const result = await summarizeDocument(
    { apiKey: 'k', baseUrl: 'https://example.com', model: 'deepseek-flash' },
    'x'.repeat(30),
    20
  )
  expect(result.calls).toBe(2)
  expect(result.conclusion).toBe('结论')
  expect(result.points).toEqual(['P', 'P'])
  vi.unstubAllGlobals()
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/doc-summary-service.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现**

`src/shared/types.ts` 末尾追加：

```ts
export interface DocSummaryRequest {
  text: string
  sourceRel: string
}

export interface DocSummaryResult {
  conclusion: string
  points: string[]
  terms: Array<{ term: string; meaning: string }>
  questions: string[]
  calls: number
  usage?: AiUsage
}
```

`src/shared/ipc.ts`：`Api.ai` 内 `synthesize` 之后加：

```ts
    summarizeDoc(request: DocSummaryRequest): Promise<DocSummaryResult>
```
并在顶部类型 import 列表加入 `DocSummaryRequest, DocSummaryResult`。

`src/preload/index.ts`：`api.ai` 内 `synthesize` 之后加：

```ts
    summarizeDoc: (request) => ipcRenderer.invoke(IPC.aiSummarizeDoc, request),
```

新建 `src/main/services/doc-summary-service.ts`：

```ts
/** A5：DeepSeek 结构化摘要，长文本分段（并发 1），复用既有 json_object 范式 */
import { chunkText, parseAiSummary } from '../../shared/doc-summary'
import type { DocSummaryResult } from '../../shared/types'
import { extractApiError, type AiChatConfig } from './ai-service'
import { recordRawUsage } from './usage-service'

const SYSTEM_PROMPT = `你是「本地知识库」的文档摘要助手。只使用提供的文本，不要编造事实；用简体中文。
只输出一个 JSON 对象，不要输出其他文字或 Markdown 代码块。
JSON 结构：
{"conclusion":"核心结论（一两句）","points":["关键要点"],"terms":[{"term":"术语","meaning":"含义"}],"questions":["待解决问题"]}`

export async function summarizeDocument(
  config: AiChatConfig,
  text: string,
  chunkSize = 12000
): Promise<DocSummaryResult> {
  const chunks = chunkText(text.trim(), chunkSize)
  if (chunks.length === 0) throw new Error('文档没有可摘要的正文')
  const merged: DocSummaryResult = {
    conclusion: '', points: [], terms: [], questions: [], calls: chunks.length
  }
  for (const chunk of chunks) {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: chunk }
        ],
        stream: false,
        temperature: 0.3,
        max_tokens: 2000,
        response_format: { type: 'json_object' }
      }),
      signal: AbortSignal.timeout(180000)
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`DeepSeek 请求失败（${response.status}）：${extractApiError(body) || body.slice(0, 200)}`)
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
      usage?: unknown
    }
    const usage = recordRawUsage('doc-summary', config.model, payload.usage)
    if (usage) merged.usage = usage
    const parsed = parseAiSummary(payload.choices?.[0]?.message?.content ?? '')
    if (!merged.conclusion) merged.conclusion = parsed.conclusion
    merged.points.push(...parsed.points)
    merged.terms.push(...parsed.terms)
    merged.questions.push(...parsed.questions)
  }
  return merged
}
```

`src/main/ipc/ai.ts`：顶部从 `../../shared/types` 的 import 加 `DocSummaryRequest, DocSummaryResult`；从 `../services/ai-service` 的 import 加已存在的 `requireAiConfig` 无需再引（它在同文件定义）；加：

```ts
import { summarizeDocument } from '../services/doc-summary-service'
```

在 `registerAiIpc()` 内 `IPC.aiSynthesize` handler 之后加：

```ts
  ipcMain.handle(
    IPC.aiSummarizeDoc,
    (_event, request: DocSummaryRequest): Promise<DocSummaryResult> => {
      if (!request || typeof request.text !== 'string' || !request.text.trim()) {
        throw new Error('参数非法：没有可摘要的正文')
      }
      return summarizeDocument(requireAiConfig(), request.text)
    }
  )
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/doc-summary-service.test.ts && pnpm typecheck && pnpm build
```
预期：1 test PASS；build 成功。

**Step 5：提交**

```bash
git add src/shared/types.ts src/shared/ipc.ts src/preload/index.ts src/main/services/doc-summary-service.ts src/main/ipc/ai.ts tests/doc-summary-service.test.ts && git commit -m "feat(tools): AI 文档摘要服务与 IPC（A5）"
```

---

### T19–T32: 工具执行器与 UI 接入

> 以下 14 个任务结构完全一致，先给出**公共骨架**（T19 一次性建立，后续任务只填各自的实现函数与测试）。这样可保证「新增工具只加一条注册表声明 + 一个实现文件，不改 UI 组件」。

### T19: ToolRunner 骨架 + 右键「工具 ▸」子菜单

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/runner.ts`
- 新建：`.../src/renderer/src/lib/tools/handlers/index.ts`
- 修改：`.../src/renderer/src/components/file-tree/FileContextMenu.tsx`（整个 Props 与菜单体）
- 修改：`.../src/renderer/src/components/file-tree/FileTree.tsx`（import + 传入 onTool）+ 徽章
- 测试：`.../tests/tool-runner.test.ts`

**Step 1：写失败测试**

```ts
// tests/tool-runner.test.ts
import { expect, it, vi } from 'vitest'

// runner.ts 顶层 import api.ts（内部读 window.api），node 下必须先 mock
vi.mock('../src/renderer/src/api', () => ({
  api: { vault: { tree: vi.fn(async () => []) } }
}))

import { runTool, registerHandler } from '../src/renderer/src/lib/tools/runner'
import type { ToolId } from '../src/shared/tool-registry'

it('按 id 分发到处理函数，并把产物写回任务', async () => {
  const handler = vi.fn(async () => ['产物.md'])
  registerHandler('csv-to-md' as ToolId, handler)
  const outputs = await runTool('csv-to-md' as ToolId, '数据.csv', {})
  expect(outputs).toEqual(['产物.md'])
  expect(handler).toHaveBeenCalledWith('数据.csv', {})
})

it('未注册的处理函数抛人话错误', async () => {
  await expect(runTool('md-to-csv' as ToolId, 'a.md', {})).rejects.toThrow('尚未实现')
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/tool-runner.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现**

新建 `src/renderer/src/lib/tools/runner.ts`：

```ts
/** 工具分发器：注册表 id → 实现函数；UI 只调用 runTool */
import type { ToolId } from '@shared/tool-registry'
import { getTool } from '@shared/tool-registry'
import { api } from '../../api'

/** DRY：所有执行器共用「库内已存在路径」集合，供 nextFreeRel 去重（Q2） */
export async function collectTaken(): Promise<Set<string>> {
  const nodes = await api.vault.tree()
  const walk = (node: { type: string; path: string; children?: unknown[] }): string[] =>
    node.type === 'file' ? [node.path] : (node.children ?? []).flatMap((child) => walk(child as typeof node))
  return new Set(nodes.flatMap((node) => walk(node)).map((path) => path.toLowerCase()))
}

export interface ToolRunOptions {
  pageRanges?: string
  start?: number
  skipFirst?: boolean
  position?: 'bottom-center' | 'bottom-right'
  fontSize?: number
  useAi?: boolean
}

export type ToolHandler = (rel: string, options: ToolRunOptions) => Promise<string[]>

const handlers = new Map<ToolId, ToolHandler>()

export function registerHandler(id: ToolId, handler: ToolHandler): void {
  handlers.set(id, handler)
}

export async function runTool(
  id: ToolId,
  rel: string,
  options: ToolRunOptions
): Promise<string[]> {
  const handler = handlers.get(id)
  if (!handler) {
    const tool = getTool(id)
    throw new Error(`工具「${tool?.name ?? id}」尚未实现`)
  }
  return handler(rel, options)
}
```

新建 `src/renderer/src/lib/tools/handlers/index.ts`（当前只做聚合，后续任务逐个加 import）：

```ts
/** 工具实现聚合入口；新增工具时在此 import 一次即可 */
export {}
```

修改 `FileContextMenu.tsx` —— 完整替换为：

```tsx
import { useEffect } from 'react'
import type { TreeNode } from '@shared/types'
import { TOOL_GROUP_LABELS, toolsForFile, type ToolId } from '@shared/tool-registry'

interface Props {
  x: number
  y: number
  node: TreeNode | null
  onNewNote: () => void
  onNewHtml: () => void
  onNewDir: () => void
  onRename: () => void
  onMove: () => void
  onDelete: () => void
  onAiLinks: () => void
  onUndoLinks: () => void
  onTool: (id: ToolId) => void
  aiEnabled: (id: ToolId) => boolean
  onToggleAi: (id: ToolId) => void
  undoFiles: number
  onClose: () => void
}

export function FileContextMenu({
  x, y, node, onNewNote, onNewHtml, onNewDir, onRename, onMove, onDelete,
  onAiLinks, onUndoLinks, onTool, aiEnabled, onToggleAi, undoFiles, onClose
}: Props): React.JSX.Element {
  useEffect(() => {
    const close = (): void => onClose()
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('blur', close)
    }
  }, [onClose])

  const left = Math.min(x, window.innerWidth - 240)
  const top = Math.min(y, window.innerHeight - 360)
  const tools = node?.type === 'file' ? toolsForFile(node.path) : []
  const groups = ['convert', 'extract', 'export'] as const

  return (
    <div
      className="tree-menu"
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {(node === null || node.type === 'dir') && (
        <>
          <button onClick={onNewNote}>新建笔记</button>
          <button onClick={onNewHtml}>新建 HTML 页面</button>
          <button onClick={onNewDir}>新建文件夹</button>
          <div className="tree-menu-sep" />
          <button onClick={onAiLinks}>AI 自动链接…</button>
          {undoFiles > 0 && (
            <button onClick={onUndoLinks}>撤销上次 AI 链接（{undoFiles} 篇）</button>
          )}
        </>
      )}
      {node?.type === 'file' && (
        <>
          <button onClick={onRename}>重命名</button>
          <button onClick={onMove}>移动到…</button>
          <div className="tree-menu-sep" />
          {tools.length > 0 && (
            <>
              <div className="tree-menu-group-label">工具 ▸</div>
              {groups.map((group) => {
                const list = tools.filter((tool) => tool.group === group)
                if (list.length === 0) return null
                return (
                  <div key={group}>
                    <div className="tree-menu-group-sub">{TOOL_GROUP_LABELS[group]}</div>
                    {list.map((tool) => (
                      <button
                        key={tool.id}
                        className="tree-menu-tool"
                        title={tool.hint}
                        onClick={() => onTool(tool.id)}
                      >
                        {tool.name}{tool.needsAi ? (aiEnabled(tool.id) ? ' · AI 开' : ' · AI 关') : ''}
                      </button>
                    ))}
                  </div>
                )
              })}
              <button
                className="tree-menu-tool-toggle"
                onClick={() => onToggleAi('doc-summary')}
              >
                切换 AI 摘要工具（Q5）
              </button>
              <div className="tree-menu-sep" />
            </>
          )}
          <button onClick={onDelete}>移入 .archive</button>
        </>
      )}
      {node?.type === 'dir' && (
        <>
          <div className="tree-menu-sep" />
          <button onClick={onDelete}>移入 .archive</button>
        </>
      )}
    </div>
  )
}
```

修改 `src/renderer/src/components/file-tree/FileTree.tsx`：

1) import 段加：

```ts
import { isEditableFile } from '@shared/file-kind'
import type { ToolId } from '@shared/tool-registry'
import { runTool } from '../../lib/tools/runner'
import '../../lib/tools/handlers'
import { nextTaskId, useTaskStore } from '../../stores/taskStore'
import { advanceTask, createTask, failTask, finishTask } from '@shared/tool-task'
```

2) `docBadge`（基线 35–41 行）替换为：

```ts
function docBadge(path: string): string | null {
  const lower = path.toLowerCase()
  if (lower.endsWith('.pdf')) return 'PDF'
  if (lower.endsWith('.docx')) return 'WORD'
  if (lower.endsWith('.pptx')) return 'PPT'
  if (lower.endsWith('.csv')) return 'CSV'
  return null
}
```

3) 文件行 `onClick`（基线 152 行）替换为（`.csv` 不是可预览文档，不能走 `openFile` 的文本/二进制分支）：

```tsx
          onClick={() => {
            if (isEditableFile(node.path) || isDocumentFile(node.path)) {
              void useDocStore.getState().openFile(node.path)
            } else {
              showNotice('该类型暂不支持预览，请通过右键「工具」处理')
            }
          }}
```

4) 在 `handleDelete` 之后新增：

```tsx
  const [aiDisabled, setAiDisabled] = useState<ReadonlySet<ToolId>>(() => new Set())

  const runToolForNode = async (id: ToolId, rel: string): Promise<void> => {
    const taskId = nextTaskId()
    useTaskStore.getState().apply({
      type: 'add',
      task: createTask(taskId, `工具：${id}`, 1)
    })
    try {
      const outputs = await runTool(id, rel, { useAi: !aiDisabled.has(id) })
      useTaskStore.getState().apply({
        type: 'patch',
        id: taskId,
        patch: { done: 1, outputs, status: 'done' }
      })
      void useVaultStore.getState().refreshTree()
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      useTaskStore.getState().apply({ type: 'patch', id: taskId, patch: { status: 'failed', hint: reason } })
      showNotice(`工具失败：${reason}`)
    }
  }
```

5) `<FileContextMenu ... />`  props 中 `undoFiles` 之前加：

```tsx
          onTool={(id) => {
            const node = menu.node
            setMenu(null)
            if (node?.type === 'file') void runToolForNode(id, node.path)
          }}
          aiEnabled={(id) => !aiDisabled.has(id)}
          onToggleAi={(id) => {
            setAiDisabled((prev) => {
              const next = new Set(prev)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }}
```

6) `advanceTask/failTask/finishTask` 三个 import 在本任务未使用会触发 `noUnusedLocals`，**实现时删掉这三个 import**，只保留 `createTask`。

7) `app.css` 末尾追加：

```css
.tree-menu-group-label { padding: 4px 10px; color: var(--muted); font-size: 11px; }
.tree-menu-group-sub { padding: 3px 10px 2px 14px; color: var(--accent); font-size: 11px; }
.tree-menu-tool { text-align: left; padding-left: 20px !important; }
.tree-menu-tool-toggle { color: var(--muted); font-size: 11.5px; }
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/tool-runner.test.ts && pnpm typecheck && pnpm build
```
预期：2 tests PASS；build 成功。

**Step 5：提交**

```bash
git add src/renderer/src/lib/tools/runner.ts src/renderer/src/lib/tools/handlers/index.ts src/renderer/src/components/file-tree/FileContextMenu.tsx src/renderer/src/components/file-tree/FileTree.tsx src/renderer/src/styles/app.css tests/tool-runner.test.ts && git commit -m "feat(tools): 工具分发器与右键工具子菜单（表驱动）"
```

---

### T20: A2 执行器 `word-to-note`

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/handlers/word-to-note.ts`
- 修改：`.../src/renderer/src/lib/tools/handlers/index.ts`（加一行 import）
- 测试：`.../tests/word-to-note.test.ts`

**Step 1：写失败测试**

```ts
// tests/word-to-note.test.ts
import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readAny: vi.fn(),
  create: vi.fn(),
  append: vi.fn(),
  tree: vi.fn()
}))

// 路径从测试文件（tests/）算起；vitest 按解析后的绝对路径匹配，与生产代码里的相对层级无关
vi.mock('../src/renderer/src/api', () => ({
  api: {
    file: {
      readAny: mocks.readAny,
      create: mocks.create,
      systemFont: vi.fn(),
      createBinary: vi.fn(),
      read: vi.fn()
    },
    vault: { tree: mocks.tree },
    events: { append: mocks.append }
  }
}))

vi.mock('../src/renderer/src/lib/tools/docx-extract', () => ({
  docxToHtml: vi.fn(async () => '<h1>方案标题</h1><p>正文</p>')
}))

import { wordToNote } from '../src/renderer/src/lib/tools/handlers/word-to-note'

it('Word → md：写同目录笔记、套模板、记事件', async () => {
  const ab = new ArrayBuffer(8)
  mocks.readAny.mockResolvedValue({ data: ab, rel: '资料/方案.docx', mtime: 1, size: 8 })
  mocks.tree.mockResolvedValue([])
  mocks.create.mockResolvedValue({ rel: '资料/方案.md', content: '', mtime: 1 })
  mocks.append.mockResolvedValue(undefined)

  const outputs = await wordToNote('资料/方案.docx', {})
  expect(outputs).toEqual(['资料/方案.md'])
  expect(mocks.create).toHaveBeenCalledTimes(1)
  const [rel, content] = mocks.create.mock.calls[0]
  expect(rel).toBe('资料/方案.md')
  expect(content).toContain('# 【方案】方案标题')
  expect(mocks.append).toHaveBeenCalledTimes(1)
})
```

**Step 2：运行确认失败**

```bash
pnpm vitest run tests/word-to-note.test.ts
```
预期：FAIL，`Failed to resolve import`。

**Step 3：写最小实现**

新建 `src/renderer/src/lib/tools/handlers/word-to-note.ts`：

```ts
/** A2：Word 正文抽取为笔记。产物与源同目录（Q1），套模板（Q4），命名走 nextFreeRel（Q2） */
import { buildDocNote } from '@shared/doc-note'
import { htmlToMarkdown } from '@shared/html-to-md'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { docxToHtml } from '../docx-extract'

export async function wordToNote(rel: string): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const md = htmlToMarkdown(await docxToHtml(binary.data))
  if (!md.trim()) throw new Error('未从 Word 文档中提取到正文')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: md,
    tool: 'Word 抽取正文',
    toolKind: 'word',
    date: new Date().toISOString().slice(0, 10)
  })
  const created = await api.file.create(target, note)
  await api.events.append({
    type: 'import',
    input: rel,
    output: created.rel,
    sources: [rel]
  })
  return [created.rel]
}

registerHandler('word-to-note', wordToNote)
```

> 测试里的 `vi.mock('../src/renderer/src/api')` 路径从 `tests/` 目录算起，vitest 会解析成绝对路径与生产代码的 import 匹配；假 api 已补 `vault.tree` 返回 `[]`，供 `collectTaken()` 使用。

`src/renderer/src/lib/tools/handlers/index.ts` 改为：

```ts
import './word-to-note'
```

**Step 4：运行确认通过**

```bash
pnpm vitest run tests/word-to-note.test.ts && pnpm typecheck && pnpm build
```
预期：1 test PASS。

**Step 5：提交**

```bash
git add src/renderer/src/lib/tools/handlers/word-to-note.ts src/renderer/src/lib/tools/handlers/index.ts tests/word-to-note.test.ts && git commit -m "feat(tools): Word 抽取正文为笔记（A2）"
```

---

### T21: A3 执行器 `ppt-to-note`

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/handlers/ppt-to-note.ts`
- 修改：`.../src/renderer/src/lib/tools/handlers/index.ts`（加 `import './ppt-to-note'`）
- 测试：`.../tests/ppt-to-note.test.ts`

**完整实现：**

```ts
/** A3：PPT 大纲抽取为笔记 */
import { buildDocNote } from '@shared/doc-note'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { parsePptx, slidesToMarkdown } from '../ppt-extract'

export async function pptToNote(rel: string): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const slides = await parsePptx(binary.data)
  if (slides.length === 0) throw new Error('该 PPT 没有可提取的文字（可能全部为图片）')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: slidesToMarkdown(slides),
    tool: 'PPT 抽取大纲',
    toolKind: 'ppt',
    date: new Date().toISOString().slice(0, 10),
    caveat: '只取文字，图片 / 图表 / 动画不进笔记'
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('ppt-to-note', pptToNote)
```

**测试（新建 `tests/ppt-to-note.test.ts`）先写、先跑、必须 FAIL；断言**：产物 rel 为 `资料/演示.md`、内容含 `## 第 1 页`、含 `只取文字` 折扣说明、`api.events.append` 被调用一次。mock 用 T20 同款（另需给 `parsePptx` 内部 JSZip 喂真实最小 pptx，可直接复用 T14 的 `makePptx()`）。

**验证命令**：

```bash
pnpm vitest run tests/ppt-to-note.test.ts && pnpm typecheck
```

**提交**：

```bash
git add src/renderer/src/lib/tools/handlers/ppt-to-note.ts src/renderer/src/lib/tools/handlers/index.ts tests/ppt-to-note.test.ts && git commit -m "feat(tools): PPT 抽取大纲为笔记（A3）"
```

---

### T22: A1 执行器 `pdf-to-note`（含启发式折扣标注）

**涉及文件：**
- 新建：`.../src/renderer/src/lib/tools/handlers/pdf-to-note.ts`
- 修改：`.../handlers/index.ts`
- 测试：`.../tests/pdf-to-note.test.ts`

**完整实现：**

```ts
/** A1：PDF 正文抽取为笔记；必须标注启发式折扣与扫描件限制 */
import { buildDocNote } from '@shared/doc-note'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { looksLikeScan, pdfPagesToMarkdown } from '@shared/pdf-text-layout'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { extractPdfPages } from '../pdf-extract'

export async function pdfToNote(rel: string): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const pages = await extractPdfPages(binary.data)
  if (looksLikeScan(pages)) throw new Error('未检测到文本层，该 PDF 可能是扫描件；本期不支持 OCR')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: pdfPagesToMarkdown(pages),
    tool: 'PDF 抽取正文',
    toolKind: 'pdf',
    date: new Date().toISOString().slice(0, 10),
    caveat: '启发式还原，标题层级 / 表格 / 多栏排版 / 页眉页脚可能失真'
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('pdf-to-note', pdfToNote)
```

**测试要点**：mock `extractPdfPages` 返回 1 页含标题行；断言产物内容同时含 `启发式还原` 与 `<!-- 第 1 页 -->`；再 mock 空文本页，断言 rejects 且报错含 `扫描件`。**先 RED 再 GREEN**。

```bash
pnpm vitest run tests/pdf-to-note.test.ts && pnpm typecheck
git add src/renderer/src/lib/tools/handlers/pdf-to-note.ts src/renderer/src/lib/tools/handlers/index.ts tests/pdf-to-note.test.ts && git commit -m "feat(tools): PDF 抽取正文为笔记并标注折扣（A1）"
```

---

### T23: A5 执行器 `doc-summary`

**涉及文件：** 新建 `.../src/renderer/src/lib/tools/handlers/doc-summary.ts`；修改 `handlers/index.ts`；测试 `.../tests/doc-summary-handler.test.ts`

**完整实现：**

```ts
/** A5：文档 → AI 摘要笔记。AI 开关由 Q5 的 options.useAi 控制 */
import { buildDocNote } from '@shared/doc-note'
import { summaryToMarkdown } from '@shared/doc-summary'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { docxToHtml } from '../docx-extract'
import { extractPdfPages } from '../pdf-extract'
import { slidesToMarkdown, parsePptx } from '../ppt-extract'
import { htmlToMarkdown } from '@shared/html-to-md'
import { pdfPagesToMarkdown } from '@shared/pdf-text-layout'

async function extractPlainText(rel: string): Promise<string> {
  const binary = await api.file.readAny(rel)
  if (rel.toLowerCase().endsWith('.pdf')) return pdfPagesToMarkdown(await extractPdfPages(binary.data))
  if (rel.toLowerCase().endsWith('.docx')) return htmlToMarkdown(await docxToHtml(binary.data))
  return slidesToMarkdown(await parsePptx(binary.data))
}

export async function docSummary(rel: string, options: { useAi?: boolean } = {}): Promise<string[]> {
  if (options.useAi === false) throw new Error('AI 摘要工具已在右键菜单中关闭，请开启后重试')
  const text = await extractPlainText(rel)
  const result = await api.ai.summarizeDoc({ text, sourceRel: rel })
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: `${summaryToMarkdown(result)}\n\n> 本次调用 ${result.calls} 次 DeepSeek。`,
    tool: 'AI 摘要',
    toolKind: 'ai',
    date: new Date().toISOString().slice(0, 10)
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('doc-summary', docSummary)
```

**测试要点**：mock `api.ai.summarizeDoc` 返回 `{ conclusion:'结论', points:['P'], terms:[], questions:[], calls:2 }`；断言产物含 `核心结论`、含 `本次调用 2 次`；`useAi:false` 时 rejects。**先 RED 再 GREEN**。

```bash
pnpm vitest run tests/doc-summary-handler.test.ts && pnpm typecheck
git add src/renderer/src/lib/tools/handlers/doc-summary.ts src/renderer/src/lib/tools/handlers/index.ts tests/doc-summary-handler.test.ts && git commit -m "feat(tools): 文档 AI 摘要笔记执行器（A5）"
```

---

### T24: Word / PPT 查看器工具条「转为笔记」

**涉及文件：**
- 修改：`.../src/renderer/src/components/documents/WordViewer.tsx`（工具条 hint 后加一个按钮）
- 修改：`.../src/renderer/src/components/documents/PptViewer.tsx`（同样位置）
- 验证：`pnpm build`

**实现要点（两个文件完全对称）**：在 `<span className="doc-toolbar-hint">…</span>` 之后插入：

```tsx
        <button
          className="doc-tool-btn"
          title="抽取正文为 md 笔记（与右键工具一致）"
          disabled={!name}
          onClick={() => {
            const rel = useDocStore.getState().path
            if (!rel) return
            void import('../../lib/tools/handlers')
              .then(() => runTool(name.toLowerCase().endsWith('.docx') ? 'word-to-note' : 'ppt-to-note', rel, {}))
              .then((outputs) => {
                if (outputs[0]) void useDocStore.getState().openFile(outputs[0])
              })
              .catch((err: unknown) => {
                useDocStore.setState({ lastError: `转为笔记失败：${String(err)}` })
              })
          }}
        >
          转为笔记
        </button>
```

import 段加：`import { runTool } from '../../lib/tools/runner'`。

> 查看器工具条原有 1 个提示 + 按钮，加上本按钮仍远低于 12 个硬上限；顶栏不变。

```bash
pnpm typecheck && pnpm build
git add src/renderer/src/components/documents/WordViewer.tsx src/renderer/src/components/documents/PptViewer.tsx && git commit -m "feat(tools): Word/PPT 查看器增加转为笔记入口"
```

---

### ✅ 批次 B/C 检查点

```bash
pnpm vitest run && pnpm typecheck && pnpm build
```
手动：对同一份 `.docx` 右键抽取两次，应得到 `方案.md` 与 `方案-2.md`（Q2）；产物头部含 `备注：` 与 `## 正文`（Q4）；删除产物应成功（T3）。

---

## 批次 D：PDF 进阶（P0-3）

### T25: C1 — 页码范围解析纯函数

**涉及文件：** 新建 `.../src/shared/page-range.ts`；测试 `.../tests/page-range.test.ts`

**测试（先写）**：

```ts
import { expect, it } from 'vitest'
import { parsePageGroups } from '../src/shared/page-range'

it('解析多组范围，输出 0-based 索引分组', () => {
  expect(parsePageGroups('1-3, 5, 8-10', 10)).toEqual([[0, 1, 2], [4], [7, 8, 9]])
})
it('中文逗号与空格可用；越界 / 倒序 / 空串报错', () => {
  expect(parsePageGroups('1，2-3', 5)).toEqual([[0], [1, 2]])
  expect(() => parsePageGroups('3-1', 10)).toThrow('无效')
  expect(() => parsePageGroups('1-99', 10)).toThrow('超出')
  expect(() => parsePageGroups('', 10)).toThrow('请输入页码')
  expect(() => parsePageGroups('a', 10)).toThrow('格式')
})
```

**实现（新建 `src/shared/page-range.ts`）**：

```ts
/** C1：页码范围解析。输入 1-based，输出 0-based 分组 */
export function parsePageGroups(input: string, totalPages: number): number[][] {
  const text = input.trim()
  if (!text) throw new Error('请输入页码范围，例如 1-3, 5, 8-10')
  const groups: number[][] = []
  for (const token of text.split(/[,，]/)) {
    const part = token.trim()
    if (!part) continue
    const match = /^(\d+)\s*(?:[-~–]\s*(\d+))?$/.exec(part)
    if (!match) throw new Error(`页码「${part}」格式不对，请用 1-3, 5 这样的写法`)
    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : start
    if (start < 1 || end < start) throw new Error(`页码「${part}」无效`)
    if (end > totalPages) throw new Error(`第 ${end} 页超出文档范围（共 ${totalPages} 页）`)
    const group: number[] = []
    for (let page = start; page <= end; page += 1) group.push(page - 1)
    groups.push(group)
  }
  if (groups.length === 0) throw new Error('没有解析出有效的页码范围')
  return groups
}
```

```bash
pnpm vitest run tests/page-range.test.ts && pnpm typecheck
git add src/shared/page-range.ts tests/page-range.test.ts && git commit -m "feat(tools): PDF 页码范围解析（C1）"
```

---

### T26: C2 — 添加页码纯函数

**涉及文件：** 修改 `.../src/renderer/src/lib/pdf-edit.ts`（末尾追加）；测试 `.../tests/pdf-page-numbers.test.ts`

**测试（先写）**：用 pdf-lib 造 3 页 PDF，调用 `addPageNumbers(ab, { fontBytes: null, start: 1, skipFirst: true, position: 'bottom-right', fontSize: 10 })`，断言产出页数仍为 3、`message` 含 `2 页`、产出可被 `PDFDocument.load` 打开。

**实现（追加到 `pdf-edit.ts` 的 `STANDARD_FONT` 定义之前）**：

```ts
/** C2：添加页码。产物由调用方新建写盘，不覆盖原文件（Q1/Q3） */
export interface PageNumberOptions {
  fontBytes?: ArrayBuffer | null
  start?: number
  skipFirst?: boolean
  position?: 'bottom-center' | 'bottom-right'
  fontSize?: number
}

export async function addPageNumbers(
  data: ArrayBuffer,
  options: PageNumberOptions
): Promise<PdfEditResult> {
  const doc = await loadPdf(data)
  const font = options.fontBytes
    ? await doc.embedFont(options.fontBytes, { subset: true })
    : await doc.embedFont(STANDARD_FONT)
  const fontSize = Math.min(36, Math.max(6, options.fontSize ?? 10))
  const start = Math.max(1, Math.floor(options.start ?? 1))
  let printed = 0
  for (const [index, page] of doc.getPages().entries()) {
    if (options.skipFirst && index === 0) continue
    const label = String(start + index)
    const { width, height } = page.getSize()
    const textWidth = font.widthOfTextAtSize(label, fontSize)
    const x = options.position === 'bottom-right' ? width - 32 - textWidth : (width - textWidth) / 2
    if (x < 0) throw new Error('页面过窄，无法添加页码')
    page.drawText(label, {
      x,
      y: Math.max(12, height * 0.04),
      size: fontSize,
      font,
      color: rgb(0.35, 0.35, 0.35)
    })
    printed += 1
  }
  if (printed === 0) throw new Error('没有需要添加页码的页面')
  return finish(doc, `已在 ${printed} 页添加页码`)
}
```

```bash
pnpm vitest run tests/pdf-page-numbers.test.ts && pnpm typecheck
git add src/renderer/src/lib/pdf-edit.ts tests/pdf-page-numbers.test.ts && git commit -m "feat(tools): PDF 添加页码纯函数（C2）"
```

---

### T27: C1 执行器 `pdf-split`

**涉及文件：** 新建 `.../src/renderer/src/lib/tools/handlers/pdf-split.ts`；修改 `handlers/index.ts`；测试 `.../tests/pdf-split.test.ts`

**完整实现：**

```ts
/** C1：按页码范围拆分为多个新 PDF；原文件不动（Q1/Q3） */
import { PDFDocument } from 'pdf-lib'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { parsePageGroups } from '@shared/page-range'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'

export async function pdfSplit(
  rel: string,
  options: { pageRanges?: string } = {}
): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const source = await PDFDocument.load(binary.data.slice(0), { ignoreEncryption: true })
  const groups = parsePageGroups(options.pageRanges ?? '', source.getPageCount())
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const outputs: string[] = []
  for (const group of groups) {
    const doc = await PDFDocument.create()
    const copied = await doc.copyPages(source, group)
    for (const page of copied) doc.addPage(page)
    const bytes = await doc.save()
    const suffix = `${group[0] + 1}-${group[group.length - 1] + 1}`
    const target = nextFreeRel(taken, dir, `${stem}-${suffix}`, '.pdf')
    taken.add(target.toLowerCase())
    const created = await api.file.createBinary(
      target,
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    )
    outputs.push(created.rel)
  }
  await api.events.append({ type: 'import', input: rel, output: outputs.join(', '), sources: [rel] })
  return outputs
}

registerHandler('pdf-split', pdfSplit)
```

**测试要点**：造 5 页 PDF，调用 `pdfSplit('报告.pdf', { pageRanges: '1-2, 4' })`，断言 `api.file.createBinary` 调用 2 次、产物 rel 为 `报告-1-2.pdf` / `报告-4.pdf`、每次产物页数分别为 2 与 1。先 RED 再 GREEN。

```bash
pnpm vitest run tests/pdf-split.test.ts && pnpm typecheck
git add src/renderer/src/lib/tools/handlers/pdf-split.ts src/renderer/src/lib/tools/handlers/index.ts tests/pdf-split.test.ts && git commit -m "feat(tools): PDF 按页码范围拆分（C1）"
```

---

### T28: C2 执行器 `pdf-add-page-numbers`

**涉及文件：** 新建 `.../src/renderer/src/lib/tools/handlers/pdf-add-page-numbers.ts`；修改 `handlers/index.ts`；测试同名 test

**完整实现：**

```ts
/** C2：添加页码；生成新文件，不覆盖原文件；中文字体缺失时给出人话提示 */
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'
import { addPageNumbers, type PageNumberOptions } from '../../pdf-edit'

export async function pdfAddPageNumbers(
  rel: string,
  options: PageNumberOptions = {}
): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const fontBytes = options.fontBytes ?? (await api.file.systemFont())
  if (!fontBytes) {
    throw new Error('未找到中文字体，页码可能显示异常；请检查系统字体后重试')
  }
  const result = await addPageNumbers(binary.data, {
    fontBytes,
    start: options.start,
    skipFirst: options.skipFirst,
    position: options.position,
    fontSize: options.fontSize
  })
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, `${stem}-页码`, '.pdf')
  const created = await api.file.createBinary(target, result.data)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('pdf-add-page-numbers', pdfAddPageNumbers)
```

> 说明：`PageNumberOptions.fontBytes` 在 T26 已声明为可选，执行器从 `api.file.systemFont()` 兜底取得；缺失时给出人话错误。

**测试要点**：mock `api.file.readAny` 返回真实 2 页 PDF、`api.file.systemFont` 返回 `null` → 断言 rejects 含 `中文字体`；再返回标准字体 ArrayBuffer → 断言 createBinary 被调用、rel 为 `报告-页码.pdf`。先 RED 再 GREEN。

```bash
pnpm vitest run tests/pdf-add-page-numbers.test.ts && pnpm typecheck
git add src/renderer/src/lib/tools/handlers/pdf-add-page-numbers.ts src/renderer/src/lib/tools/handlers/index.ts src/renderer/src/lib/pdf-edit.ts tests/pdf-add-page-numbers.test.ts && git commit -m "feat(tools): PDF 添加页码执行器（C2）"
```

---

### T29: PdfViewer 编辑前备份 + 二级条接入 C1/C2

**涉及文件：** 修改 `.../src/renderer/src/components/documents/PdfViewer.tsx`

**实现要点：**

1) `applyEdit`（基线 171–189 行）在 `await useDocStore.getState().saveBinaryDoc(...)` **之前**插入：

```ts
      // Q3/G7：覆盖式编辑前先备份原文件到 .archive
      await api.file.backup(path)
```

2) `ToolName` 联合末尾加 `'split' | 'pagenum'`。

3) `pdf-edit-bar`（基线 333–347 行）末尾追加两个按钮：

```tsx
          <button disabled={busy} onClick={() => openTool('split')} title="按页码范围拆分为多个新 PDF">拆分…</button>
          <button disabled={busy} onClick={() => openTool('pagenum')} title="添加页码并生成新 PDF">页码…</button>
```

4) `dialogTitle` 映射加：

```ts
      split: '按页码范围拆分',
      pagenum: '添加页码'
```

5) `dialog` 渲染体（基线 378–420 行）追加：

```tsx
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
```

6) `confirmDialog`（基线 240–273 行）末尾加分支：

```ts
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
```

7) import 段加 `import { runTool } from '../../lib/tools/runner'`。

**验证**：

```bash
pnpm typecheck && pnpm build
git add src/renderer/src/components/documents/PdfViewer.tsx src/renderer/src/lib/pdf-edit.ts && git commit -m "feat(tools): PDF 编辑前备份并接入拆分/页码工具条（C1/C2/G7）"
```

---

## 批次 E：表格（P0-4）

### T30: D1 — CSV ↔ Markdown 纯函数

**涉及文件：** 新建 `.../src/shared/csv-md.ts`；测试 `.../tests/csv-md.test.ts`

**测试（先写）**：

```ts
import { expect, it } from 'vitest'
import {
  parseCsv, toCsv, csvToMarkdown, markdownTableToRows, decodeCsvBytes
} from '../src/shared/csv-md'

it('RFC 4180：字段含逗号、引号、换行', () => {
  const rows = parseCsv('name,note\r\n"张三","他说""你好"",\n第二行"\r\n')
  expect(rows).toEqual([
    ['name', 'note'],
    ['张三', '他说"你好",\n第二行']
  ])
  expect(toCsv([['a,b'], ['c"d']])).toContain('"a,b"')
  expect(toCsv([['a,b'], ['c"d']])).toContain('"c""d"')
})

it('md 表格转义竖线与换行；往返一致', () => {
  const md = csvToMarkdown([['列 1', '列 2'], ['a|b', 'x\ny']])
  expect(md).toContain('a\\|b')
  expect(md).toContain('x<br>y')
  expect(markdownTableToRows(md)).toEqual([['列 1', '列 2'], ['a|b', 'x\ny']])
})

it('编码探测：UTF-8 BOM 与 GBK', () => {
  expect(decodeCsvBytes(new Uint8Array([0xEF, 0xBB, 0xBF, 0x61]))).toBe('a')
  expect(decodeCsvBytes(new Uint8Array([0xD6, 0xD0, 0xCE, 0xC4]))).toBe('中文')
})
```

**实现（新建 `src/shared/csv-md.ts`）**：

```ts
/** D1：CSV ↔ Markdown 表格，纯字符串处理，零依赖 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i]
    if (quoted) {
      if (char === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1 }
        else quoted = false
      } else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else field += char
  }
  row.push(field)
  rows.push(row)
  while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop()
  }
  return rows
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  const encode = (value: string): string =>
    /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
  return '\uFEFF' + rows.map((row) => row.map(encode).join(',')).join('\r\n') + '\r\n'
}

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>').trim()
}

export function csvToMarkdown(rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return ''
  const width = Math.max(...rows.map((row) => row.length))
  const pad = (row: readonly string[]): string[] => [
    ...row.map(cell), ...Array(Math.max(0, width - row.length)).fill('')
  ]
  const head = pad(rows[0])
  const lines = [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.slice(1).map((row) => `| ${pad(row).join(' | ')} |`)
  ]
  return lines.join('\n')
}

export function markdownTableToRows(md: string): string[][] {
  const lines = md
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|') && line.endsWith('|'))
  return lines
    .map((line) =>
      line
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim().replace(/\\\|/g, '|').replace(/<br>/g, '\n'))
    )
    .filter((row, index) => !(index === 1 && row.every((cell) => /^:?-{3,}:?$/.test(cell))))
}

export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3))
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gbk').decode(bytes)
  }
}
```

```bash
pnpm vitest run tests/csv-md.test.ts && pnpm typecheck
git add src/shared/csv-md.ts tests/csv-md.test.ts && git commit -m "feat(tools): CSV 与 Markdown 表格互转纯函数（D1）"
```

---

### T31: D1 执行器 `csv-to-md`

**涉及文件：** 新建 `.../src/renderer/src/lib/tools/handlers/csv-to-md.ts`；改 `handlers/index.ts`；测试 `tests/csv-to-md.test.ts`

**完整实现：**

```ts
/** D1：CSV → md 表格笔记 */
import { buildDocNote } from '@shared/doc-note'
import { csvToMarkdown, decodeCsvBytes, parseCsv } from '@shared/csv-md'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'

export async function csvToMd(rel: string): Promise<string[]> {
  const binary = await api.file.readAny(rel)
  const rows = parseCsv(decodeCsvBytes(new Uint8Array(binary.data)))
  if (rows.length === 0) throw new Error('CSV 文件是空的')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.md')
  const note = buildDocNote({
    stem,
    sourceRel: rel,
    body: csvToMarkdown(rows),
    tool: 'CSV 转表格',
    toolKind: 'csv',
    date: new Date().toISOString().slice(0, 10)
  })
  const created = await api.file.create(target, note)
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('csv-to-md', csvToMd)
```

**测试要点**：造 GBK 编码 CSV（`new TextDecoder` 无法直接造，用 `Buffer.from('中文,a\r\n1,2\r\n','gbk')` 需 iconv——改用 UTF-8 BOM 用例即可），断言产物内容含 `| 列 |` 模板与模板头。先 RED 再 GREEN。

```bash
pnpm vitest run tests/csv-to-md.test.ts && pnpm typecheck
git add src/renderer/src/lib/tools/handlers/csv-to-md.ts src/renderer/src/lib/tools/handlers/index.ts tests/csv-to-md.test.ts && git commit -m "feat(tools): CSV 转 Markdown 表格执行器（D1）"
```

---

### T32: D1 执行器 `md-to-csv`

**涉及文件：** 新建 `.../src/renderer/src/lib/tools/handlers/md-to-csv.ts`；改 `handlers/index.ts`；测试 `tests/md-to-csv.test.ts`

**完整实现：**

```ts
/** D1：md 表格 → CSV 产物（走 G1 create-binary，不进 binaryBuffers） */
import { markdownTableToRows, toCsv } from '@shared/csv-md'
import { basenameOf, nextFreeRel, parentDirOf, splitExt } from '@shared/next-free-rel'
import { collectTaken, registerHandler } from '../runner'
import { api } from '../../../api'

export async function mdToCsv(rel: string): Promise<string[]> {
  const source = await api.file.read(rel)
  const rows = markdownTableToRows(source.content)
  if (rows.length === 0) throw new Error('这篇笔记里没有找到 Markdown 表格')
  const dir = parentDirOf(rel)
  const stem = splitExt(basenameOf(rel)).stem
  const taken = await collectTaken()
  const target = nextFreeRel(taken, dir, stem, '.csv')
  const text = toCsv(rows)
  const bytes = Buffer.from(text, 'utf8')
  const created = await api.file.createBinary(
    target,
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  )
  await api.events.append({ type: 'import', input: rel, output: created.rel, sources: [rel] })
  return [created.rel]
}

registerHandler('md-to-csv', mdToCsv)
```

> 执行器运行在渲染进程且 `nodeIntegration: false`，**没有 `Buffer`**。改用 `new TextEncoder().encode(text).buffer`：

```ts
  const bytes = new TextEncoder().encode(text)
  const created = await api.file.createBinary(target, bytes.buffer as ArrayBuffer)
```

**测试要点**：mock `api.file.read` 返回含表格的 md；断言 createBinary 的 rel 为 `笔记.csv`、产物字节解码后含 `列名`。先 RED 再 GREEN。

```bash
pnpm vitest run tests/md-to-csv.test.ts && pnpm typecheck
git add src/renderer/src/lib/tools/handlers/md-to-csv.ts src/renderer/src/lib/tools/handlers/index.ts tests/md-to-csv.test.ts && git commit -m "feat(tools): Markdown 表格转 CSV 执行器（D1）"
```

---

## 批次 F：收尾验证

### T33: 全量自动化验证

**涉及文件：** 无（只跑命令）

```bash
cd "C:/Users/wanlite/.config/superpowers/worktrees/本地知识库/feat-file-tools-p0"
pnpm typecheck      # 预期：无错误
pnpm vitest run     # 预期：全部用例 PASS（基线 348 + 新增约 30 用例）
pnpm build          # 预期：electron-vite build 成功
git status --short  # 预期：无未提交文件
```

若任一命令失败，先按报错定位，**不要跳过**； histories 中每个任务都给出了可单独重跑的命令。

---

### T34: 手工冒烟清单（不需自动化，逐条打勾）

1. 顶栏控件数量仍为 **9**，无新增按钮。
2. 文件树右键 `.pdf` → 有「工具 ▸」且含 4 项；右键 `.docx`/`.pptx` 各 2 项；右键 `.csv` 1 项；右键 `.md` 1 项；右键 `.exe` 无「工具 ▸」。
3. PDF 右键「移入 .archive」成功（G4）。
4. 对 `方案.docx` 连续两次抽取 → `方案.md`、`方案-2.md`（Q2），两份都套模板头（Q4）。
5. PDF 抽取产物含「启发式还原」与「可能出现失真」提示；扫描件报错含「未检测到文本层」。
6. Word/PPT 查看器工具条各出现 1 个「转为笔记」按钮，点击后打开新笔记。
7. AI 摘要：右键菜单显示「AI 开/关」，关闭后执行报「已在右键菜单中关闭」（Q5）；开启后产物含 `本次调用 N 次`。
8. PDF 拆分输入 `1-2, 4` → 生成 `报告-1-2.pdf`、`报告-4.pdf`，原 `报告.pdf` 仍在。
9. PDF 页码产物 `报告-页码.pdf`，原文件仍在；任一 PDF 编辑保存后 `.archive` 出现备份副本（Q3/G7）。
10. CSV → md 与 md → CSV 产物都能在文件树看到、能删除。
11. 右下角任务中心：进行中数量、进度、取消、失败清单齐全（G8）。
12. 无新增依赖：`git diff 5127f6b -- package.json pnpm-lock.yaml` 为空。

---

## 7. 计划风险与需用户决策项

| # | 风险 | 影响 | 建议处置 |
| --- | --- | --- | --- |
| R1 | **Q6 与 §5.2 的 CSV 可见性冲突**：决策 Q6 说「只让产物进树，源类型不扩」，但 §5.2 又要求 `.csv` 右键「转为 md 表格」。本计划把 `.csv` 同时列入输出与输入白名单，因此用户自己放进来的 CSV 也会显示 | 与 Q6 字面有偏差 | 已在 T1 测试中固化此解释（`.csv` 可见、`.xlsx` 不可见）。若 team-lead 认为不符，应在 T1 之前改 `TOOL_INPUT_EXTS` 并把 CSV→md 入口改到侧栏新建下拉 |
| R2 | **vitest 无法解析 `?url`**（T16） | 若不加 alias，A1 取文测试失败 | T16 已给出 `worker-stub.ts` + `vitest.config.ts` alias 方案；这是测试配置改动，不影响浏览器构建 |
| R3 | **mammoth 双路径**（T13） | 测试与浏览器运行参数不同，漏掉双路径会导致「测试绿、应用红」 | 必须用 `typeof Buffer !== 'undefined'` 判断；`nodeIntegration: false` 已核实 |
| R4 | **大文件与 IPC 拷贝**（Q8） | 单个 80MB PDF 过 IPC 会有明显拷贝开销 | P0 只做单文件工具，不做批量；已在注册表 `duration: 'task'` 标记长任务并走任务中心 |
| R5 | **AI 额度**（Q5） | A5 长文档分段多次调用 | T23 产物写明调用次数；右键菜单提供单独开关；建议首版把分段上限固定 4 段（T18 `chunkSize=12000`）由用户拍板是否调整 |
| R6 | **工具执行器的树刷新竞态** | `api.vault.tree()` 与产物写盘之间存在时间窗，可能导致重名判断基于旧树 | 所有写盘均用 `wx` flag（T4），竞态只会得到「同名产物已存在」的可读错误，不会覆盖；T20–T32 写盘后统一 `refreshTree()` |
| R7 | **T20–T32 的 mock 路径** | 测试里 `vi.mock` 的相对路径容易写错 | 每个任务的 Step 1 都给了测试骨架；照抄后先跑 RED，若报「cannot resolve module」只修 mock 路径，不要改生产代码 |
| R8 | **顶栏零新增按钮是硬约束** | 若后续有人图省事往 TopBar 加按钮即违规 | T34 冒烟第 1 条专门检查；`TopBar.tsx` 不在任何任务的修改清单中 |

---

**文档结束。** 任务总数：34。
