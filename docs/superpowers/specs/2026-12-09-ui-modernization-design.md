# UI 现代化重设计（砚墨·冷钢蓝）设计规格

日期：2026-12-09

## 1. 背景与目标

现有界面功能完整但呈"原生灰盒"观感：全局 6px 圆角、单一主蓝 `#3b6ea8`、灰阶层次弱、组件密度散乱。目标是在**不改信息架构与核心交互**的前提下，把应用升级为"精致工具风"：

- 主方向：砚墨·冷钢蓝（情绪板方案 A，用户已选定）
- 亮色：冷灰白底 + 白纸面板，借一点暖纸的克制感
- 暗色：深灰蓝底 + 提亮强调色，借一点科技感（焦点环微光）
- 明暗双主题全部按新体系重做
- 字体图标零外部依赖，离线可用

情绪板与设计锚点：`spark-output/board/inkstone-moodboard.html`、`spark-output/context/board.json`（探索产物，不入库）。

## 2. 范围

**做**：设计 token 重写；基础组件（按钮/输入/滚动条/焦点态）翻新；外壳（顶栏/侧栏/标签栏/状态栏）尺寸与样式精修；文件树、编辑器、预览、搜索、对话页、插件抽屉、对话框、表格的视觉升级；编辑器纸面底色与分屏留白；对话消息列限宽收紧。

**不做**：新增功能；调整导航结构或交互逻辑；引入组件库/图标库/字体包；重做信息架构；动效系统（只保留微过渡）。

## 3. 设计决策

### 3.1 色彩变量

沿用现有变量名，新增少量 token；旧变量全部保留，避免大面积改名。

**亮色 `:root`**

| Token | 旧值 | 新值 |
| --- | --- | --- |
| `--bg` | `#f7f7f8` | `#F5F6F8` |
| `--panel` | `#ffffff` | `#FFFFFF` |
| `--panel-2` | `#f2f3f5` | `#EDEFF3` |
| `--border` | `#e2e2e6` | `#E3E6EA` |
| `--border-strong` | `#cfd3d9` | `#C9D0D8` |
| `--text` | `#1f2328` | `#1F242B` |
| `--muted` | `#6e7781` | `#646E78` |
| `--hover` | `#f0f1f3` | `#ECEFF2` |
| `--accent` | `#3b6ea8` | `#2F6690` |
| `--accent-bg` | `#e8f0fa` | `#E3EDF5` |
| `--code-bg` | `#f6f8fa` | `#F3F5F7` |
| `--quote-bg` | `#f7f8fa` | `#F4F6F8` |
| `--scrollbar` | `#c9ced6` | `#C6CCD3` |
| `--selection-bg` | `rgba(59,110,168,.2)` | `rgba(47,102,144,.18)` |
| `--active-line` | `rgba(59,110,168,.07)` | `rgba(47,102,144,.06)` |
| `--danger` | `#b3261e` | `#B3261E`（沿用） |
| `--mark-bg` | `#fff1a8` | `#FFF1A8`（沿用） |
| `--warn-bg` / `--warn-border` / `--error-bg` / `--error-border` / `--snippet` | 沿用 | 沿用 |

新增：

| Token | 值 |
| --- | --- |
| `--accent-strong` | `#1F4A6B` |
| `--focus-ring` | `rgba(47,102,144,.35)` |
| `--backdrop` | `rgba(15,20,26,.38)` |
| `--shadow-sm` | `0 1px 2px rgba(23,29,38,.06)` |
| `--shadow-md` | `0 4px 12px rgba(23,29,38,.08)` |
| `--shadow-lg` | `0 12px 32px rgba(23,29,38,.14)` |

**暗色 `html[data-theme='dark']`**

| Token | 新值 |
| --- | --- |
| `--bg` | `#14171C` |
| `--panel` | `#1B2027` |
| `--panel-2` | `#232A33` |
| `--border` | `#2E3642` |
| `--border-strong` | `#3F4A58` |
| `--text` | `#E7EAEE` |
| `--muted` | `#97A1AC` |
| `--hover` | `#252C36` |
| `--accent` | `#6FA8D8` |
| `--accent-bg` | `#22303F` |
| `--accent-strong` | `#8FBEE4` |
| `--code-bg` | `#171B21` |
| `--quote-bg` | `#1C2129` |
| `--danger` | `#F2A6A0` |
| `--scrollbar` | `#465059` |
| `--selection-bg` | `rgba(111,168,216,.28)` |
| `--active-line` | `rgba(111,168,216,.07)` |
| `--focus-ring` | `rgba(111,168,216,.4)` |
| `--backdrop` | `rgba(8,10,14,.55)` |
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,.35)` |
| `--shadow-md` | `0 4px 14px rgba(0,0,0,.4)` |
| `--shadow-lg` | `0 16px 40px rgba(0,0,0,.55)` |

旧 `--shadow` 保留（`rgba(20,24,28,.18)` / 暗色 `rgba(0,0,0,.5)`），存量引用逐步迁移到三档，不强制一次替换。

### 3.2 字体与字号

- 字体栈不变：`system-ui, 'Segoe UI', 'Microsoft YaHei', sans-serif`；等宽 `ui-monospace, 'Cascadia Code', Consolas, monospace`。
- 新增字号 token：`--fs-11:11px; --fs-12:12px; --fs-13:13px; --fs-14:14px; --fs-15:15px; --fs-18:18px; --fs-22:22px`。
- 正文基准保持 14px 不变（避免整站重排）；UI 微文本用 11/12；对话框标题 15/600；欢迎页标题 22/600。
- 数字统一 `font-variant-numeric: tabular-nums`（用量、日期、字数）。
- 行高：UI 1.45；编辑器与预览 1.7。
- `body` 增加 `-webkit-font-smoothing: antialiased`（Windows 下由系统渲染，不改变度量）。

### 3.3 间距 / 圆角 / 阴影 / 动效 / 焦点

- 间距 token：`--sp-1:4px; --sp-2:8px; --sp-3:12px; --sp-4:16px; --sp-5:24px; --sp-6:32px`，新样式一律引用；存量魔法数字渐进替换。
- 圆角 token：`--r-sm:6px`（树行、小件）、`--r-md:10px`（按钮、输入、分段控件）、`--r-lg:14px`（卡片、对话框）、`--r-pill:999px`（chips/徽章）。
- 阴影只用于：对话框、悬浮菜单、下拉、卡片 hover、分段控件选中项。层级优先用边框与底色表达，不滥用阴影。
- 动效：`--dur-1:120ms; --dur-2:180ms; --ease:cubic-bezier(.2,.7,.3,1)`。仅对 background/border/box-shadow/opacity/transform 过渡；`@media (prefers-reduced-motion: reduce)` 下禁用非必要过渡。
- 焦点：`:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }`；输入框聚焦额外 `box-shadow: 0 0 0 3px var(--focus-ring)`。

## 4. 组件规范

| 组件 | 规范 |
| --- | --- |
| 按钮 | 高 28px，padding 4px 12px，圆角 `--r-md`，1px `--border` 描边，hover 染 `--hover`；`.active` 用 `--accent-bg` + `--accent` 文字；主操作（现有主按钮样式）填充 `--accent`、白字，hover `--accent-strong` |
| 输入框 / 下拉 / 文本域 | 高 30px，圆角 `--r-md`，bg `--panel`；聚焦边框 `--accent` + 3px focus 环 |
| 文件树行 | 高 26px，圆角 `--r-sm`，左右外边距 6px；hover `--hover`；当前项 `--accent-bg` + `inset 2px 0 0 --accent` 左条；目录行字重 600、字号 13 |
| 侧页签（文件/搜索/摘录/导入） | 分段控件：容器 `--panel-2` 圆角 8、内边距 3；按钮高 26、字号 12、muted；选中项白底（暗色 `--panel`）+ `--shadow-sm` + 文字 `--text` |
| 标签栏 | 高 36px；活跃页 `--panel` 底 + 底部 2px `--accent` 下划线；非活跃 muted；未保存点保留 |
| 状态栏 | 高 24px，字号 11，muted，`--border` 上边框 |
| 顶栏 | 高 48px；标题 14/600；库切换按钮 pill（圆角 8，padding 4px 8px，hover `--hover`） |
| 标签/徽章（chips） | pill 圆角，字号 11，padding 2px 10px；来源 chips 沿用 `--accent-bg`/`--accent` 语义 |
| 对话框 | 宽度 `min(520px, 92vw)`；圆角 `--r-lg`；`--shadow-lg`；遮罩 `--backdrop`（120ms 淡入）；标题 15/600，头底分隔线 `--border` |
| 表格（插件/事件/库列表） | 外框圆角 `--r-md`、1px `--border`；表头字号 11、`letter-spacing:.06em`、muted；行 hover `--hover`；单元格紧凑 padding 6px 10px |
| 滚动条 | 宽/高 8px；thumb 圆角 4px、`--border` 2px 透明边；轨道透明 |
| CodeMirror | 光标 `--accent`；选区 `--selection-bg`；当前行 `--active-line`；行号 gutter muted、背景 `--panel`；自动补全面板圆角 `--r-md`、`--shadow-md` |
| 预览 | 正文颜色 `--text`，链接 `--accent`；代码块 `--code-bg` 圆角 8；引用块 `--quote-bg` + 左侧 3px `--border-strong` |

## 5. 布局精修

| 区域 | 调整 |
| --- | --- |
| 外壳 | 主区底色 `--bg`；侧栏与编辑面板 `--panel`，形成"面板浮于底"的层次；侧栏宽度保持 260px |
| 顶栏 | 高度 42 → 48px；底边框 `--border` |
| 标签栏 | 高度 38 → 36px |
| 状态栏 | 高度 26 → 24px |
| 侧页签 | 行式 4 按钮改为分段控件（容器+内边距+选中态）；活跃类已有（`button.active`），零 JSX 改动 |
| 文件树 | 行高约 26px 保持（现 padding 4px 8px）；改为圆角 6px + 左右外边距 6px + 当前项 inset 左条；缩进仍 14px/级 |
| 编辑器 | write 模式现值保持：`max-width 780px` + `padding 40px 24px 32vh` 居中（已达标，仅微调字号行高）；source/split 模式 `cm-content` 水平内边距 0 → 16px；CodeMirror 画布与 gutter 底色 `--bg` → `--panel`（纸面白，与面板一致，gutter 用 border 分隔） |
| 预览 | 分屏预览已为 `padding 16px 24px` 全宽，保持结构只做排版统一；不另设单独预览模式与限宽 |
| 对话页 | 消息列 `.chat-msg` 已居中，`max-width 860 → 780px`（与编辑器对齐）；输入区圆角 8 → 12px，聚焦在描边变色基础上加 3px `--focus-ring` 光晕 |
| 右栏抽屉 | 宽度保持 `clamp(360px, 30vw, 440px)`；头部统一高 44px、标题 13 → 14/600；内容内边距统一 16px |
| 欢迎/空态 | 标题 22/600；副文 muted；按钮 pill；无图标堆叠 |

## 6. 实施方式

- **只改 `src/renderer/src/styles/app.css`**（渲染层唯一全局样式文件）：
  1. 重写顶部 token 区（`:root` 与 `html[data-theme='dark']`），保留全部旧变量名；
  2. 基础层（reset/按钮/输入/kbd/滚动条/焦点）按组件规范更新；
  3. 其余按域（外壳/树/编辑/预览/搜索/对话/插件/对话框/表格）在原位置替换与追加，选择器名一律保留；
  4. 限宽用对称 padding 实现，不新增 DOM。
- **JSX 零改动为原则**；若活跃态需要现有 DOM 无法表达的类名，最多允许 3 处小改动，且必须在实施计划中列明。
- 不引入任何依赖、字体文件、图标库或用例脚本。

## 7. 无障碍与兼容

- 对比度：`--text`/`--panel`、`--muted`/`--panel`、`--muted`/`--bg`、白字/`--accent`、暗色同等组合均需 ≥ 4.5:1，实施时逐一核算。
- 焦点可见：所有可交互元素 `:focus-visible` 有 2px 焦点环；不全局移除 outline。
- 状态不单靠颜色：当前树行同时有底色与左侧色条；选中页签同时有底色与下划线。
- `prefers-reduced-motion` 降级为无过渡。
- 目标平台 Windows（Electron 45/Chromium），使用系统字体，无需额外回退。

## 8. 验证计划

1. `pnpm typecheck`、`npx vitest run`（334 用例）、`pnpm build` 全部通过。
2. 改造前：用 CDP 打开 test-vault，在亮/暗主题下截取基线截图（主界面、对话页、插件抽屉、库菜单），存临时目录，不入库。
3. 改造后：同角度重截，人工对比层次、密度、圆角、对比度；重点检查对话框、工具条、树、聊天输入区。
4. 冒烟回归：沿用既有 CDP 方案重跑关键交互（树渲染、开文件、搜索、对话页、插件抽屉开合、库菜单表格、对话框打开），确认无布局回归。
5. 对比度抽查：按第 7 节组合用计算值核对。

## 9. 风险与回归点

- 全局 `button`/`input` 样式影响所有对话框与工具条：逐页截图核对。
- CodeMirror 内部样式需覆盖 `.cm-*`，仅改外层不够。
- 旧 `--shadow` 引用处若未迁移会与新阴影不一致：保留旧变量兜底，逐处替换。
- 树行 margin 与内联 `paddingLeft` 叠加可能轻微错位：实现后检查多层级目录。
- 12/13px 中文在 Windows 下的清晰度：以本机渲染为准，必要时对 `--fs-11` 用途限定为辅助信息。
- 暗色下强调色过亮会刺眼：`--accent` 仅用于链接/选中/焦点，不大面积填充。

## 10. 不在本次范围

- 任何功能新增或行为变更（含侧栏增删页签、拖拽分栏、快捷键改动）。
- 图标体系与插画资产。
- 响应式断点（桌面窗口自适应沿用现状）。
- 动画体系（只保留微过渡）。
- 学习教练页的独立重设计（继承共享组件样式即可，不单独调整布局）。
