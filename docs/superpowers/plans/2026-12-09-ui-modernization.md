# UI 现代化重设计（砚墨·冷钢蓝）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改任何 JSX 与交互的前提下，重写 `src/renderer/src/styles/app.css`，把界面升级为「砚墨·冷钢蓝」精致工具风，明暗双主题全部生效。

**Architecture:** 按依赖顺序推进：先重写 token 层（色/字号/间距/圆角/阴影/动效）与基础层（按钮/输入/滚动条/焦点），再逐域替换组件样式（外壳 → 文件树/搜索 → 编辑器/预览 → 对话页/表格 → 对话框/浮层 → 徽章统一），每个任务以 `pnpm build` 转绿为完成标志；视觉验证用 CDP 截图脚本在改造前/中/后三个检查点取证；最后跑全量测试与交互回归。

**Tech Stack:** 纯 CSS（CSS Variables，单文件 `app.css`，4128 行）；Electron 45 + React 19 + electron-vite；验证用 Node 24 内置 WebSocket 驱动 CDP（无 Puppeteer）。

**Spec:** `docs/superpowers/specs/2026-12-09-ui-modernization-design.md`

## Global Constraints

- **只改 `src/renderer/src/styles/app.css`**，这是唯一的产品文件改动；JSX 零改动（本计划不含任何例外，选择器全部为现有类名）。`src/renderer/src/main.tsx:5` 是唯一入口 `import './styles/app.css'`。
- CSS 无单测：每个任务的「测试」= `pnpm build` 通过（vite 会把 CSS 语法错误当构建失败）+ 指名断言（grep / CDP）。**构建失败即红，不得进入下一任务。**
- 不引入任何依赖、字体文件、图标库；字体栈保持不变。
- 保留全部旧变量名（`--bg`…`--active-line`），只改值；新增 token 只增不改名。
- 中文界面，不新增任何文案，不加 emoji。
- **不自动 git commit**；全部任务完成、用户明确要求后再统一提交。临时脚本与截图不入库。
- 冒烟只在 `test-vault`；操作 userData `config.json` 前必须备份、结束后恢复，**绝不 cat / 打印配置内容**（含真实 DeepSeek Key）；不触碰 `F:\work\学习\408\计算机网络`。
- 冒烟基线：`test-vault` 只有 `欢迎.md` 与 `笔记/链接示例.md`；收尾必须恢复到该基线（如出现 `.kb`/`.archive`/`plugins` 一并删除）。
- Windows + Git Bash：杀 Electron 用 PowerShell `Get-NetTCPConnection -LocalPort 9223` 找 PID 后 `Stop-Process -Force`，不用 `taskkill /PID`；临时 config 用 `node -e` + `JSON.stringify` 写、路径用正斜杠。

---

### Task 1: 基线截图与 CDP 工具（before）

**Files:**
- Create（临时，Task 10 删除）: `tmp-ui-shots.mjs`（仓库根目录）
- 截图输出: `C:/Users/wanlite/AppData/Local/Temp/inkstone-ui-shots/before/`（不入库）

**Interfaces:**
- Produces: 可复用的截图+交互断言脚本，用法 `node tmp-ui-shots.mjs before|checkpoint|after`；三次运行分别产出对应目录下的 5 张 PNG 与 PASS/FAIL 汇总。

- [ ] **Step 1: 确认基线构建与测试库状态**

```bash
cd "F:\work\本地知识库"
pnpm build
ls -A test-vault
```

Expected: 构建成功；`ls` 输出 `欢迎.md` 与 `笔记` 两项。

- [ ] **Step 2: 备份 config 并写入指向 test-vault 的临时 config**

```bash
CONFIG="$APPDATA/local-knowledge-base/config.json"
cp "$CONFIG" "$CONFIG.smoke-bak"
node -e "const fs=require('fs');fs.writeFileSync(process.argv[1], JSON.stringify({ lastVault: 'F:/work/本地知识库/test-vault' }, null, 2))" "$CONFIG"
```

Expected: 无输出；`$CONFIG.smoke-bak` 存在。备份含真实 Key，禁止读取/打印其内容。

- [ ] **Step 3: 写截图 + 断言脚本 `tmp-ui-shots.mjs`**

完整内容：

```js
import { writeFileSync, mkdirSync } from 'node:fs'

const PORT = 9223
const NAME = process.argv[2] ?? 'before'
const OUT = `C:/Users/wanlite/AppData/Local/Temp/inkstone-ui-shots/${NAME}`
mkdirSync(OUT, { recursive: true })

let pass = 0
let fail = 0
function check(label, ok) {
  if (ok) {
    pass++
    console.log(`PASS ${label}`)
  } else {
    fail++
    console.error(`FAIL ${label}`)
  }
}

async function endpoint() {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`)
      const list = await res.json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('CDP 端口未就绪')
}

const ws = new WebSocket(await endpoint())
let seq = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    if (msg.error) reject(new Error(JSON.stringify(msg.error)))
    else resolve(msg.result)
  }
}
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
})

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })

const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))
    .result?.value

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitFor(expression, label) {
  for (let i = 0; i < 80; i++) {
    if (await evaluate(expression)) return true
    await sleep(250)
  }
  console.error(`超时：${label}`)
  return false
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'))
  console.log(`已保存 ${name}.png`)
}

// 1. 文件树渲染
check('文件树至少 2 行', await waitFor(`document.querySelectorAll('.tree-row.file').length >= 2`, '文件树'))
check('目录行存在 .dir 类', await evaluate(`!!document.querySelector('.tree-row.dir')`))

// 2. 打开文件 → 编辑器 + 标签
await evaluate(`document.querySelector('.tree-row.file').click() ?? null`)
check('编辑器有内容', await waitFor(`(document.querySelector('.cm-content')?.textContent ?? '').length > 0`, '编辑器'))
check('出现活跃标签页', await waitFor(`!!document.querySelector('.tab.active')`, '标签页'))
await sleep(400)
await shot('01-editor-light')

// 3. 暗色主题
await evaluate(`document.documentElement.dataset.theme = 'dark'`)
await sleep(300)
await shot('02-editor-dark')
check('暗色属性生效', await evaluate(`document.documentElement.dataset.theme === 'dark'`))
await evaluate(`document.documentElement.dataset.theme = 'light'`)
await sleep(200)

// 4. 搜索页签
await evaluate(`document.querySelectorAll('.side-tabs button')[1].click()`)
check('搜索输入框出现', await waitFor(`!!document.querySelector('.search-input')`, '搜索面板'))
await shot('03-search-light')
await evaluate(`document.querySelectorAll('.side-tabs button')[0].click()`)

// 5. 对话页 + 插件抽屉
await evaluate(`document.querySelector('.ai-page-btn').click()`)
check('对话页渲染', await waitFor(`!!document.querySelector('.chat-page')`, '对话页'))
await sleep(400)
await shot('04-chat-light')
await evaluate(`document.querySelector('.chat-plugin-manage')?.click() ?? null`)
check('插件抽屉渲染', await waitFor(`!!document.querySelector('.plugin-table')`, '插件抽屉'))
await shot('05-plugin-drawer')

// 6. 库菜单
await evaluate(`document.querySelector('.vault-switch .vault-path')?.click() ?? null`)
check('库菜单出现', await waitFor(`!!document.querySelector('.vault-menu')`, '库菜单'))
await shot('06-vault-menu')
await evaluate(`document.querySelector('.vault-switch .vault-path')?.click() ?? null`)

// 7. Ctrl+K 快速打开 → Esc 关闭
await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))`)
check('快速打开出现', await waitFor(`!!document.querySelector('.quick-open-mask')`, '快速打开'))
await shot('07-quick-open-light')
await evaluate(`document.querySelector('.quick-open-input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
await sleep(300)

// 8. 回到编辑器
await evaluate(`document.querySelector('.ai-page-btn').click()`)
await sleep(300)

console.log(`SUMMARY ${NAME} PASS=${pass} FAIL=${fail}`)
ws.close()
process.exit(fail === 0 ? 0 : 1)
```

- [ ] **Step 4: 启动 Electron 并跑 before 截图**

先以后台方式启动（Bash 工具的 `run_in_background`）：

```bash
cd "F:\work\本地知识库" && "./node_modules/electron/dist/electron.exe" . --remote-debugging-port=9223
```

再运行脚本：

```bash
cd "F:\work\本地知识库" && node tmp-ui-shots.mjs before
```

Expected: 输出 7 张 `已保存 *.png`，最后一行 `SUMMARY before PASS=10 FAIL=0`（脚本内共 10 个 `check()`）。

- [ ] **Step 5: 结束进程、恢复 config、验证清理**

```bash
powershell -NoProfile -Command 'Get-NetTCPConnection -LocalPort 9223 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force }'
CONFIG="$APPDATA/local-knowledge-base/config.json"
cp "$CONFIG.smoke-bak" "$CONFIG" && rm "$CONFIG.smoke-bak"
ls -A test-vault
ls "C:/Users/wanlite/AppData/Local/Temp/inkstone-ui-shots/before"
```

Expected: 端口释放、无 electron 进程残留；test-vault 仍是 `欢迎.md`、`笔记`（若 app 生成了 `.kb`，执行 `rm -rf test-vault/.kb` 后复查）；before 目录 7 张 PNG。

- [ ] **Step 6: 不提交**。`git status` 只应出现 `tmp-ui-shots.mjs`（未跟踪临时文件）与既有探索产物。

---

### Task 2: Token 层与基础层重写

**Files:**
- Modify: `src/renderer/src/styles/app.css:1-139`（`:root`、dark 块、body、button、`::selection`、滚动条及新增基础规则）

**Interfaces:**
- Produces（后续任务只许消费这些 token）：色板 `--bg/--panel/--panel-2/--border/--border-strong/--text/--muted/--hover/--accent/--accent-strong/--accent-bg/--code-bg/--quote-bg/--shadow/--shadow-sm/--shadow-md/--shadow-lg/--focus-ring/--backdrop`；字号 `--fs-11…--fs-22`；间距 `--sp-1…--sp-6`；圆角 `--r-sm:6px/--r-md:10px/--r-lg:14px/--r-pill:999px`；动效 `--dur-1/--dur-2/--ease`；布局 `--topbar-h:48px/--tabbar-h:36px/--statusbar-h:24px`。

- [ ] **Step 1: 用新 token 整块替换 `:root`**

把文件第 1–29 行的 `:root { ... }` 整块替换为：

```css
:root {
  color-scheme: light;
  --bg: #F5F6F8;
  --panel: #FFFFFF;
  --panel-2: #EDEFF3;
  --border: #E3E6EA;
  --border-strong: #C9D0D8;
  --text: #1F242B;
  --muted: #646E78;
  --hover: #ECEFF2;
  --accent: #2F6690;
  --accent-strong: #1F4A6B;
  --accent-bg: #E3EDF5;
  --code-bg: #F3F5F7;
  --quote-bg: #F4F6F8;
  --shadow: rgba(20, 24, 28, 0.18);
  --shadow-sm: 0 1px 2px rgba(23, 29, 38, 0.06);
  --shadow-md: 0 4px 12px rgba(23, 29, 38, 0.08);
  --shadow-lg: 0 12px 32px rgba(23, 29, 38, 0.14);
  --danger: #B3261E;
  --warn-bg: #FFF4E5;
  --warn-border: #F0D9B5;
  --error-bg: #FDECEA;
  --error-border: #F5C6C0;
  --snippet: #3F4A56;
  --mark-bg: #FFF1A8;
  --scrollbar: #C6CCD3;
  --selection-bg: rgba(47, 102, 144, 0.18);
  --active-line: rgba(47, 102, 144, 0.06);
  --focus-ring: rgba(47, 102, 144, 0.35);
  --backdrop: rgba(15, 20, 26, 0.38);
  --topbar-h: 48px;
  --tabbar-h: 36px;
  --statusbar-h: 24px;
  --fs-11: 11px;
  --fs-12: 12px;
  --fs-13: 13px;
  --fs-14: 14px;
  --fs-15: 15px;
  --fs-18: 18px;
  --fs-22: 22px;
  --sp-1: 4px;
  --sp-2: 8px;
  --sp-3: 12px;
  --sp-4: 16px;
  --sp-5: 24px;
  --sp-6: 32px;
  --r-sm: 6px;
  --r-md: 10px;
  --r-lg: 14px;
  --r-pill: 999px;
  --dur-1: 120ms;
  --dur-2: 180ms;
  --ease: cubic-bezier(0.2, 0.7, 0.3, 1);
}
```

- [ ] **Step 2: 整块替换暗色块**

把 `html[data-theme='dark'] { ... }`（原第 31–56 行）替换为：

```css
html[data-theme='dark'] {
  color-scheme: dark;
  --bg: #14171C;
  --panel: #1B2027;
  --panel-2: #232A33;
  --border: #2E3642;
  --border-strong: #3F4A58;
  --text: #E7EAEE;
  --muted: #97A1AC;
  --hover: #252C36;
  --accent: #6FA8D8;
  --accent-strong: #8FBEE4;
  --accent-bg: #22303F;
  --code-bg: #171B21;
  --quote-bg: #1C2129;
  --shadow: rgba(0, 0, 0, 0.5);
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-md: 0 4px 14px rgba(0, 0, 0, 0.4);
  --shadow-lg: 0 16px 40px rgba(0, 0, 0, 0.55);
  --danger: #F2A6A0;
  --warn-bg: #3A3020;
  --warn-border: #5A4A2A;
  --error-bg: #3A2422;
  --error-border: #5E332F;
  --snippet: #B7C0C9;
  --mark-bg: #5A4D1A;
  --scrollbar: #465059;
  --selection-bg: rgba(111, 168, 216, 0.28);
  --active-line: rgba(111, 168, 216, 0.07);
  --focus-ring: rgba(111, 168, 216, 0.4);
  --backdrop: rgba(8, 10, 14, 0.55);
}
```

- [ ] **Step 3: body 增加行高与抗锯齿**

`body { ... }` 块内 `background: var(--bg);` 之后追加：

```css
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
```

- [ ] **Step 4: 在 `[hidden]` 块之后插入全局焦点规则**

```css
:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}

input:focus-visible,
select:focus-visible,
textarea:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--focus-ring);
}
```

- [ ] **Step 5: 按钮基础层**

`button { ... }` 块替换为：

```css
button {
  font: inherit;
  padding: 4px 12px;
  border: 1px solid var(--border);
  background: var(--panel);
  border-radius: var(--r-md);
  cursor: pointer;
  color: var(--text);
  transition:
    background var(--dur-1) var(--ease),
    border-color var(--dur-1) var(--ease),
    color var(--dur-1) var(--ease);
}
```

（不加固定 height：11px 小按钮与 24px 状态栏按钮会被撑破。）

- [ ] **Step 6: 对话框共用输入类 `.ai-input`**

`.ai-input` 与 `.ai-input:focus` 两块（原第 1791–1805 行）替换为：

```css
.ai-input {
  font: inherit;
  font-size: 13px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  outline: none;
  background: var(--panel);
  color: var(--text);
  width: 100%;
}

.ai-input:focus {
  border-color: var(--accent);
}
```

（聚焦光晕由 Step 4 的全局 `input:focus-visible` 统一提供，浏览器对文本输入框在鼠标聚焦时也会命中该伪类。`.ai-input` 被 CaptureDialog / VaultDialogs / FileOpDialog / PluginCreatorDialog / ReuseDialog / ImportPreviewDialog / AiPanel 共 25 处使用，改这一处即覆盖全部对话框表单；`.source-picker-item input` 等是 checkbox，只调 margin，不受影响。）

- [ ] **Step 7: 选区与滚动条**

`::selection` 块替换为：

```css
::selection {
  background: var(--selection-bg);
}
```

滚动条块替换为：

```css
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-thumb {
  background: var(--scrollbar);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: content-box;
}
```

- [ ] **Step 8: 追加减弱动效与等宽数字规则（放在滚动条之后）**

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}

.statusbar,
.chat-usage-item,
.chat-price-badge,
.today-stat strong,
.ai-quiz-score,
.plugin-event-time {
  font-variant-numeric: tabular-nums;
}
```

- [ ] **Step 9: 构建并断言旧色值已清除**

```bash
pnpm build
grep -n "#3b6ea8\|#f7f7f8\|#e8f0fa" src/renderer/src/styles/app.css
```

Expected: 构建成功；grep 无输出（旧主色/底色已不存在）。若 grep 命中，说明有遗漏的硬编码值，逐处替换为对应新 token 后再构建。

---

### Task 3: 外壳（顶栏 / 标签栏 / 侧页签 / 状态栏 / 右栏抽屉 / 库菜单 / 欢迎页）

**Files:**
- Modify: `src/renderer/src/styles/app.css`（对应既有选择器，全部原地替换）

- [ ] **Step 1: 顶栏标题与库切换按钮**

`.topbar .title` 块中 `font-size: 13px;` 改为 `font-size: 14px;`。

`.vault-switch .vault-path` 块替换为：

```css
.vault-switch .vault-path {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 8px;
  background: transparent;
  border-color: transparent;
  cursor: pointer;
}
```

- [ ] **Step 2: 库菜单与模式菜单浮层**

`.vault-menu` 块中三行改为：

```css
  padding: 6px;
  border-radius: var(--r-md);
  box-shadow: var(--shadow-md);
```

（其余属性保持原样。）

`.mode-menu-list` 块中两行改为：

```css
  border-radius: var(--r-md);
  box-shadow: var(--shadow-md);
```

- [ ] **Step 3: 标签栏**

`.tabbar` 块中 `background: var(--panel-2);` 改为 `background: var(--bg);`（高度已由 `--tabbar-h` 自动变 36px，活跃下划线样式保留）。

- [ ] **Step 4: 侧页签改分段控件**

把 `.side-tabs`、`.side-tabs button` 两个块（原第 518–529 行）整体替换为：

```css
.side-tabs {
  display: flex;
  gap: 2px;
  padding: 3px;
  margin: 0 8px 8px;
  background: var(--panel-2);
  border-radius: 8px;
}

.side-tabs button {
  flex: 1;
  height: 26px;
  padding: 0 8px;
  font-size: 12px;
  color: var(--muted);
  background: transparent;
  border: none;
  border-radius: var(--r-sm);
}

.side-tabs button:hover {
  color: var(--text);
  background: var(--hover);
}

.side-tabs button.active {
  color: var(--text);
  background: var(--panel);
  box-shadow: var(--shadow-sm);
}

.side-tabs .side-capture {
  margin-left: 0;
}
```

（4 个按钮分别是 文件 / 搜索 / 摘录 / 导入，`.side-capture` 上的旧 `margin-left: auto` 必须归零。）

- [ ] **Step 5: 状态栏**

`.statusbar` 块中 `font-size: 11.5px;` 改为 `font-size: 11px;`（高度已由 `--statusbar-h` 变 24px）。

- [ ] **Step 6: 右栏抽屉头部**

`.right-drawer-head` 块替换为：

```css
.right-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 44px;
  padding: 0 10px 0 14px;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}
```

`.right-drawer-title` 块替换为：

```css
.right-drawer-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}
```

抽屉宽度 `clamp(360px, 30vw, 440px)` 保持不变。

- [ ] **Step 7: 欢迎页标题**

`.welcome h1` 块替换为：

```css
.welcome h1 {
  margin: 0;
  font-size: var(--fs-22);
  font-weight: 600;
}
```

- [ ] **Step 8: 构建**

```bash
pnpm build
```

Expected: 成功，无 CSS 警告。

- [ ] **Step 9: 中途检查点截图（light/dark 主界面）**

按 Task 1 Step 2 备份 config 并写临时 config → 后台启动 electron → `node tmp-ui-shots.mjs checkpoint` → 按 Task 1 Step 5 杀进程、恢复 config。

Expected: `SUMMARY checkpoint PASS=10 FAIL=0`；`checkpoint/` 下 7 张 PNG，人工确认：顶栏更高、侧页签为分段控件、状态栏更薄、标签栏活跃页白色浮起。

---

### Task 4: 文件树与搜索面板

**Files:**
- Modify: `src/renderer/src/styles/app.css`

- [ ] **Step 1: 树行圆角、间距与字号**

`.tree-row` 块替换为：

```css
.tree-row {
  padding: 4px 8px;
  margin: 0 6px 2px;
  border-radius: var(--r-sm);
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
  font-size: 13px;
}
```

在 `.tree-row:hover` 块之后新增：

```css
.tree-row.dir {
  font-weight: 600;
}
```

- [ ] **Step 2: 当前项左条**

`.tree-row.active` 块替换为：

```css
.tree-row.active {
  background: var(--accent-bg);
  color: var(--accent);
  box-shadow: inset 2px 0 0 var(--accent);
}
```

- [ ] **Step 3: 右键菜单浮层**

`.tree-menu` 块中两行改为：

```css
  border-radius: var(--r-md);
  box-shadow: var(--shadow-md);
```

- [ ] **Step 4: 搜索输入与选择条**

`.search-input` 块中两行改为：

```css
  padding: 6px 10px;
  border-radius: var(--r-md);
```

`.search-selection-bar` 块中 `border-radius: 6px;` 改为 `border-radius: var(--r-md);`。

`.search-kind` 块中 `border-radius: 5px;` 改为 `border-radius: var(--r-sm);`。

- [ ] **Step 5: 构建**

```bash
pnpm build
```

Expected: 成功。

---

### Task 5: 编辑器、预览与 CodeMirror

**Files:**
- Modify: `src/renderer/src/styles/app.css`

- [ ] **Step 1: 编辑器纸面底色**

`.editor-host .cm-editor` 块中 `background: var(--bg);` 改为 `background: var(--panel);`。

`.editor-host .cm-gutters` 块中 `background: var(--bg);` 改为 `background: var(--panel);`。

- [ ] **Step 2: 光标与补全面板**

`.editor-host .cm-cursor` 块中 `border-left-color: var(--text);` 改为 `border-left-color: var(--accent);`。

`.editor-host .cm-tooltip` 块替换为：

```css
.editor-host .cm-tooltip {
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  box-shadow: var(--shadow-md);
}
```

- [ ] **Step 3: 分屏/源码模式右侧留白（write 模式 780px 限宽保持不动）**

`.editor-pane[data-mode='source'] .cm-content, .editor-pane[data-mode='split'] .cm-content` 块中 `padding: 14px 0;` 改为 `padding: 14px 16px;`。

- [ ] **Step 4: 预览代码块**

`.markdown-body code` 块中 `border-radius: 4px;` 改为 `border-radius: var(--r-sm);`。

`.markdown-body pre` 块替换为：

```css
.markdown-body pre {
  background: var(--code-bg);
  border: 1px solid var(--border);
  padding: 12px 14px;
  border-radius: 8px;
  overflow: auto;
}
```

- [ ] **Step 5: 构建**

```bash
pnpm build
```

Expected: 成功。

---

### Task 6: 对话页、插件抽屉与表格

**Files:**
- Modify: `src/renderer/src/styles/app.css`

- [ ] **Step 1: 消息列限宽 780px**

`.chat-msg` 块中 `max-width: 860px;` 改为 `max-width: 780px;`。

- [ ] **Step 2: 范围切换与抽屉页签圆角**

`.chat-scope-switch` 块中 `border-radius: 7px;` 改为 `border-radius: 8px;`。

`.chat-scope-switch button.active` 块中 `box-shadow: 0 1px 2px var(--shadow);` 改为 `box-shadow: var(--shadow-sm);`。

`.chat-drawer-tabs` 块中 `border-radius: 7px;` 改为 `border-radius: 8px;`。

- [ ] **Step 3: 聊天输入区**

`.chat-page-input textarea` 块中 `border-radius: 8px;` 改为 `border-radius: 12px;`，并追加 `padding: 10px 12px;`（替换原 `padding: 9px 11px;`）。

`.chat-page-input textarea:focus` 块替换为：

```css
.chat-page-input textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--focus-ring);
}
```

- [ ] **Step 4: 用量与价格徽章改 pill**

`.chat-usage-item` 与 `.chat-price-badge` 两块中 `border-radius: 9px;` 均改为 `border-radius: var(--r-pill);`。

- [ ] **Step 5: 插件表（`.plugin-table`）整块替换**

替换对象：`.plugin-table`、`.plugin-table th, .plugin-table td`、`.plugin-table th` 三块整体替换为下方代码，并删除原 `.plugin-table tr.invalid td` 独立块（规则已并入下方）。

```css
.plugin-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  overflow: hidden;
}

.plugin-table th,
.plugin-table td {
  padding: 6px 10px;
  text-align: left;
  vertical-align: top;
  border-bottom: 1px solid var(--border);
}

.plugin-table tbody tr:last-child td {
  border-bottom: none;
}

.plugin-table th {
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.06em;
  color: var(--muted);
  white-space: nowrap;
  background: var(--panel-2);
}

.plugin-table tbody tr:hover td {
  background: var(--hover);
}

.plugin-table tr.invalid td {
  background: var(--error-bg);
}

.plugin-table tr.invalid:hover td {
  background: var(--error-bg);
}
```

（`tr.invalid td` 的旧规则已并入上方整块，删除原独立 `.plugin-table tr.invalid td` 块避免重复。）

- [ ] **Step 6: 库表格（`.vault-table`）整块替换**

替换对象：`.vault-table`、`.vault-table th, .vault-table td`、`.vault-table th`、`.vault-table tr.active td`、`.vault-table .vault-table-path` 五块整体替换为下方代码（表头字重 500 → 600）。

```css
.vault-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  overflow: hidden;
}

.vault-table th,
.vault-table td {
  text-align: left;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}

.vault-table tbody tr:last-child td {
  border-bottom: none;
}

.vault-table th {
  color: var(--muted);
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.06em;
  background: var(--panel-2);
}

.vault-table tbody tr:hover td {
  background: var(--hover);
}

.vault-table tr.active td {
  background: var(--accent-bg);
}

.vault-table .vault-table-path {
  max-width: 260px;
  color: var(--muted);
}
```

- [ ] **Step 7: 若干卡片/提示圆角统一**

`.file-ops-card` 块中 `border-radius: 8px;` 改为 `border-radius: var(--r-md);`。

`.chat-page-error` 块中 `border-radius: 6px;` 改为 `border-radius: var(--r-sm);`。

- [ ] **Step 8: 构建**

```bash
pnpm build
```

Expected: 成功。

---

### Task 7: 对话框、浮层与快速打开

**Files:**
- Modify: `src/renderer/src/styles/app.css`

- [ ] **Step 1: 遮罩统一**

`.capture-mask` 块中 `background: rgba(0, 0, 0, 0.35);` 改为 `background: var(--backdrop);`。

`.quick-open-mask` 块中 `background: rgba(20, 24, 28, 0.25);` 改为 `background: var(--backdrop);`。

- [ ] **Step 2: 对话框卡片**

`.capture-card` 块替换为：

```css
.capture-card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-lg);
  padding: 16px;
  width: 520px;
  max-width: 92vw;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
```

- [ ] **Step 3: 快速打开面板**

`.quick-open` 块中两行改为：

```css
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-lg);
```

- [ ] **Step 4: 对话框标题字级**

`.synthesis-head strong` 块中 `font-size: 14px;` 改为 `font-size: var(--fs-15);`。

`.source-picker-head` 块中 `font-size: 13px;` 改为 `font-size: var(--fs-14);`。

- [ ] **Step 5: 对话框内部预览面板圆角 6 → 8**

以下块的 `border-radius: 6px;` 均改为 `border-radius: 8px;`：`.synthesis-preview-wrap`、`.source-picker-list`、`.import-intro`、`.import-preview`、`.reuse-pre`、`.plugin-test-reply`。

- [ ] **Step 6: 构建**

```bash
pnpm build
```

Expected: 成功。

---

### Task 8: 徽章与气泡统一（pill / 10px）

**Files:**
- Modify: `src/renderer/src/styles/app.css`

- [ ] **Step 1: 聊天气泡圆角统一为 10px**

`.ai-bubble` 块中 `border-radius: 8px;` 改为 `border-radius: var(--r-md);`。

- [ ] **Step 2: 徽章类统一为 pill**

以下块的 `border-radius` 改为 `var(--r-pill)`（各自保持原有其它属性）：

- `.ai-pinned-chip`（原 `10px`）
- `.ai-source-chip`（原 `10px`）
- `.study-key-chip`（原 `12px`）
- `.plugin-tag`（原 `8px`）
- `.file-ops-kind`（原 `8px`）
- `.folder-link-kind`（原 `8px`）
- `.plugin-event-type`（原 `8px`）
- `.ai-weak-chip`（原 `10px`）

- [ ] **Step 3: 构建**

```bash
pnpm build
```

Expected: 成功。

---

### Task 9: 无障碍核算（对比度与焦点）

**Files:**
- 无文件改动（若核算失败才改 token 值）

- [ ] **Step 1: 复算规格要求的关键对比度组合**

```bash
node -e "
const lum=h=>{const c=h.replace('#','').match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]};
const cr=(a,b)=>{const l1=lum(a),l2=lum(b);return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2)};
console.log('light text/panel', cr('#1F242B','#FFFFFF'));
console.log('light muted/panel', cr('#646E78','#FFFFFF'));
console.log('light muted/bg', cr('#646E78','#F5F6F8'));
console.log('light white/accent', cr('#FFFFFF','#2F6690'));
console.log('light accent/accent-bg', cr('#2F6690','#E3EDF5'));
console.log('dark text/panel', cr('#E7EAEE','#1B2027'));
console.log('dark muted/panel', cr('#97A1AC','#1B2027'));
console.log('dark muted/bg', cr('#97A1AC','#14171C'));
console.log('dark panel/accent', cr('#1B2027','#6FA8D8'));
console.log('dark accent/accent-bg', cr('#6FA8D8','#22303F'));
"
```

Expected（已预核）：`15.61 / 5.19 / 4.80 / 6.13 / 5.17 / 13.57 / 6.25 / 6.85 / 6.45 / 5.29`，全部 ≥ 4.5。另注意：`--muted` 在 `--panel-2` 上为 4.51，属最低余量组合，**不得再调暗 `--muted` 或 `--panel-2`**。

- [ ] **Step 2: 断言焦点与降级规则存在**

```bash
grep -n "focus-visible\|prefers-reduced-motion\|--focus-ring" src/renderer/src/styles/app.css | head -20
```

Expected: 能看到 Task 2 加入的 `:focus-visible`、输入框 focus 环、`prefers-reduced-motion` 块与 token。

- [ ] **Step 3: 不通过时的修正规则**

若任一组合 < 4.5：只许调整 Token（提高 `--muted` 亮度对暗色、加深 `--accent` 对亮色），不得改动组件结构；修改后重跑 Step 1。

---

### Task 10: 全量验证、after 截图对比与清理

**Files:**
- Delete（临时）: `tmp-ui-shots.mjs`
- 截图输出: `C:/Users/wanlite/AppData/Local/Temp/inkstone-ui-shots/after/`

- [ ] **Step 1: 全量检查**

```bash
cd "F:\work\本地知识库"
pnpm typecheck
npx vitest run
pnpm build
```

Expected: typecheck 无错误；vitest 45 文件 / 334 用例全过；build 成功。

- [ ] **Step 2: after 截图与交互回归**

按 Task 1 Step 2 备份 config 并写临时 config → 后台启动 electron → `node tmp-ui-shots.mjs after` → 按 Task 1 Step 5 杀进程、恢复 config。

Expected: `SUMMARY after PASS=10 FAIL=0`，`after/` 下 7 张 PNG。若任何断言 FAIL，按 systematic-debugging 处理后再重跑，禁止带病进入下一步。

- [ ] **Step 3: 人工对比 before / checkpoint / after**

逐张对比三个目录同名 PNG（01 编辑器亮色、02 暗色、03 搜索、04 对话页、05 插件抽屉、06 库菜单、07 快速打开）。检查清单：

- 层次：面板浮于灰底之上（sidebar/editor 白、bg 灰、tabbar 灰）
- 密度：树行 13px、状态栏 11px、按钮 12/13px 不显拥挤
- 圆角与阴影：对话框 14px + 大阴影；浮层 10px + 中阴影
- 对比度：正文/次要文字在两种主题下均清晰；暗色无刺眼大面积高亮
- 细节：活跃树行左条、活跃页签下划线、分段控件选中态、聊天输入区焦点环均可见

- [ ] **Step 4: 清理**

```bash
rm -f tmp-ui-shots.mjs
CONFIG="$APPDATA/local-knowledge-base/config.json"
ls "$CONFIG.smoke-bak" 2>/dev/null || echo "备份已恢复（无残留）"
ls -A test-vault
git status --short
```

Expected: 临时脚本已删；无 `.smoke-bak` 残留；test-vault 只有 `欢迎.md`、`笔记`（若出现 `.kb`/`.archive`/`plugins` 则删除后复查）；`git status` 只显示 `src/renderer/src/styles/app.css` 被修改 + 未跟踪的 `docs/superpowers/plans/` 与既有探索产物（`spark-output/`、`vibe_images/`）。

- [ ] **Step 5: 汇报，不提交**

向用户汇报：改动文件清单（仅 `app.css`）、插入/删除行数、三阶段截图位置、10 项交互断言结果、334 用例结果。等待用户明确要求后再提交（建议提交信息：`style: 重设计界面为砚墨冷钢蓝现代视觉`）。

---

## 风险与回滚

- 单文件、纯 CSS：回滚 = `git checkout -- src/renderer/src/styles/app.css`（执行前确认工作区没有用户其它未提交改动）。
- CodeMirror 内部样式已用 `.editor-host .cm-*` 作用域限定，不会外溢；改动仅 4 处（bg×2、cursor、tooltip）。
- 表格 `border-collapse: separate` 后若出现单元格错位，优先检查 `border-spacing: 0` 是否被遗漏。
- `.side-tabs` 分段控件依赖 `App.tsx` 现有 `button.active` 类（已确认存在），无需 JSX 改动。
- 暗色截图若整体过暗/过亮，只动 `--bg/--panel/--panel-2` 三档灰阶，不动强调色。
