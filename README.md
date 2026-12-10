<div align="center">

# 本地知识库

**你的笔记，就是你磁盘上的一个文件夹。**

本地优先的 Markdown 知识库桌面应用：双向链接 + 关系图谱 + AI 学习闭环 + 插件化管家

![License](https://img.shields.io/badge/license-MIT-blue)
![Release](https://img.shields.io/github/v/release/wanlte/Inkstone)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)

</div>

> **English** — A local-first Markdown knowledge base for the desktop. Your notes stay as plain `.md` files in a folder you own: wikilinks and a graph view for structure, an AI learning loop (learning paths, Feynman review, quizzes, mistake book, daily review), a single-file plugin kernel with trigger-word routing, and a butler workflow that imports local files read-only and records where each note gets reused. No cloud, no database, no lock-in.
>
> Tech: Electron · React 19 · TypeScript · CodeMirror 6 · Zustand · DeepSeek

<!--
界面截图待补：建议放 docs/screenshots/ 下并在此处引用
| 主界面 | 关系图谱 | AI 测验 |
| --- | --- | --- |
| ![主界面](docs/screenshots/main.png) | ![图谱](docs/screenshots/graph.png) | ![AI](docs/screenshots/quiz.png) |
-->

## 为什么再做一个笔记应用

- **数据是你的，不是我数据库里的一行**：整库就是普通 `.md` 文件，用 VS Code、Obsidian、git 都能直接打开，删掉这个应用笔记也不会消失。
- **默认不出本机**：没有账号、没有同步服务、没有遥测。AI 请求只发送你显式选中的笔记片段，API Key 只存在你本机的配置文件里。
- **为「学会」而设计，不只是「记下」**：从 AI 学习路径到费曼复述、AI 出题、错题本、每日复习，形成可追踪的闭环，而不是又一个收藏夹。

## 功能

### 写作

- CodeMirror 6 编辑器，实时预览 Markdown
- `[[` 触发笔记名补全，支持 `[[笔记|别名]]`
- 格式工具栏、聚焦模式、打字机模式
- 速记捕获对话框：一句话价值、标签、来源，产出统一模板

### 统一笔记模板

- 新建笔记、速记摘录、AI 综述保存、AI 创建文件、本地导入全部套用同一模板：`# 【名称】结论`、备注 / 介绍 / 标签 / 来源｜记录日期、正文四段、关联、复用记录
- AI 批量创建文件缺少模板头时自动包裹；更新旧笔记不改动原有结构

### 结构与文件管理

- 文件树右键管理：新建笔记 / 新建目录 / 重命名 / 移动 / 删除
- 删除移入**知识库内 `.archive/`**，可从文件夹手动恢复，不直接抹掉内容
- 重命名或移动前展示**断链影响**，可选择批量修复所有引用
- 内置模板列表，作为统一模板的覆盖选项
- 多标签页 + 按知识库保存会话（重新打开时恢复）

### 知识库管理

- 启动自动恢复上次打开的知识库；没有记录时弹出库选择清单
- 库清单以表格展示名称 / 备注 / 路径，一键切换
- 新建库向导：名称 → 备注 → 介绍 → 存放路径（路径不存在自动创建，非空目录拒绝写入）
- 当前库信息可编辑，元数据保存在 `<库>/.kb/vault.json`

### 链接与检索

- 反向链接面板、未解析链接提示
- 局部关系图谱与全库图谱
- 全文搜索（MiniSearch）与快速切换（Quick Switcher）

### AI 学习闭环

- 按目录生成**学习路径**，节点级对话教练
- 针对当前笔记生成**改进草稿**，对比后一键应用
- **费曼复述**：用自己的话讲清概念，AI 打分并指出缺口
- **AI 出题与判分**，答错的题进入**错题本**，按间隔重复安排**每日复习**
- 学习日志与学习统计（连续天数、掌握度）

### AI 协作与可观测性

- 笔记间**链接建议**，跨文件夹建立链接可预览、应用、撤销
- 多来源**综合生成**并标注**引用**，点击可回溯原文
- 批量文件整理计划：先给方案，确认后应用，可撤销
- Token **用量统计**，看得见每次 AI 调用花了多少

### 插件与事件

- 单文件插件 `plugins/<名称>/plugin.md`：介绍、版本、触发词、输入字段、依赖、系统提示词、输出模板
- 输入 `/触发词 问题`（兼容全角「／」）或点选插件 chip 即可路由；无命中走默认问答，qa 永远只基于库内检索并标注来源
- creator 模式：回答五个问题由 AI 起草插件定义，本地预览确认后才创建；卸载只移入 `.disabled/`，不删除文件
- 每次问答、插件调用、导入、复用都追加一条事件到 `<库>/.kb/events.jsonl`（只追加），对话页抽屉可按来源过滤查看

### 导入与复用

- 本地文件导入（.md / .txt，≤2MB）：源文件全程只读；文件名→名称、首段→介绍、绝对路径→来源、当天→记录日期，预览确认后才写入库内
- 搜索命中行与 AI 回答来源处均可「复用」：两栏对比原文与回填后内容，确认后仅在「复用记录」追加一行，带 mtime 冲突保护

## 快速开始

直接下载安装（Windows x64）：[最新 Release](https://github.com/wanlte/Inkstone/releases/latest)。安装包未签名，首次运行 SmartScreen 会提示。

从源码运行：环境要求 Node.js ≥ 20.19（推荐 22 LTS）、pnpm。

```bash
git clone https://github.com/wanlte/Inkstone.git
cd Inkstone
pnpm install
pnpm dev
```

首次启动会提示选择或新建知识库，并自动生成配置文件；在左侧「学习」面板填入 DeepSeek API Key 即可开始使用 AI 功能。

## 配置 AI（DeepSeek）

API Key 支持三种来源，优先级从高到低：

| 优先级 | 来源 | 位置 | 适用场景 |
| --- | --- | --- | --- |
| 1 | 进程环境变量 | `DEEPSEEK_API_KEY` | CI / 临时调试 |
| 2 | `.env` 文件 | 项目根目录 `.env`（优先）或用户数据目录 | 开发期，不想写入配置文件 |
| 3 | 本地配置文件 | `config.json`（面板保存也写这里） | 日常使用 |

```bash
# 方式二：复制示例后填值
cp .env.example .env
```

`.env`、`config.json`、学习日志、错题本均已被 `.gitignore` 排除，不会误提交。

> 面板中填写的 Key 可能被更高优先级的 `.env` 覆盖。界面会显示当前 Key 的实际来源，避免「改了却没生效」。

## 目录结构

```text
src/
├── main/        主进程：窗口、IPC、知识库/文件/索引/搜索/链接/AI/插件/事件服务
├── preload/     contextBridge 暴露 window.api（sandbox + contextIsolation）
├── renderer/    React 界面：编辑器、文件树、图谱、AI 面板、聊天页、库管理
└── shared/      主进程与渲染层共用的纯逻辑：链接解析、模板、插件解析、事件序列化、保留目录…

tests/           Vitest 单元测试
test-vault/      演示用知识库样例（纯示例内容）
```

知识库内的 `.kb/`（元数据与事件日志）、`.archive/`（删除归档）、`plugins/`（插件定义）为保留目录，不出现在文件树、搜索与链接索引中。

架构要点：渲染层不直接碰文件系统，所有读写经 `preload` 暴露的 IPC 进主进程；可测试的纯逻辑全部下沉到 `src/shared`，因此单元测试不依赖 Electron 环境。

## 开发与测试

```bash
pnpm dev         # 启动开发模式（热更新）
pnpm build       # 构建产物到 out/
pnpm typecheck   # tsc --noEmit
pnpm test        # Vitest 全量测试
```

当前测试规模：45 个测试文件、334 个用例，覆盖链接解析、学习进度、错题本与复习排期、统一模板与复用追加、插件解析与注册、事件序列化、保留目录排除、归档删除、文件重命名迁移、AI 输出解析、配置优先级等核心逻辑。

## 打包与发布

```bash
pnpm dist:win    # 构建并产出 Windows 安装包到 release/
```

推送 `v*` 标签会触发 GitHub Actions（`.github/workflows/release.yml`）：校验 tag 与 `package.json` 版本一致 → 类型检查与全量测试 → 打包 NSIS 安装包 → 发布到 GitHub Release。

```bash
pnpm version patch        # 或 minor / major：改版本号并打 tag
git push --follow-tags
```

安装包暂未做代码签名，首次运行时 SmartScreen 会提示；图标使用 Electron 默认图标，放入 `build/icon.png`（≥256px）后自动替换。

## 隐私与数据

- 笔记与索引全部保存在你选择的本地目录，应用不做任何上传
- API Key 存储在 Electron `userData/config.json`，仅主进程可读，不暴露给页面脚本
- 仓库内不包含任何密钥、个人笔记或学习记录（已通过 `.gitignore` 强制排除）

## 已知限制

- 目前仅支持 DeepSeek 兼容接口，未做多模型适配
- 无云同步与多设备协作，同步需自行用 git / Syncthing 等工具
- 插件为本机单文件定义（plugin.md），无插件市场与远程分发；事件日志只追加，暂未做压缩归档

## License

[MIT](LICENSE)
