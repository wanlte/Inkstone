import type { PluginMeta } from './plugin-markdown'

export type PluginKind = 'prompt' | 'capability'

export interface BuiltinPlugin {
  meta: PluginMeta
  kind: PluginKind
  systemPrompt: string
  outputTemplate: string
}

export const BUILTIN_PLUGINS: BuiltinPlugin[] = [
  {
    meta: {
      slug: 'qa',
      name: '默认问答',
      intro: '只依据知识库检索结果作答，并标注来源',
      version: '1.0.0',
      triggers: ['问答', '提问'],
      inputFields: ['问题'],
      depends: []
    },
    kind: 'prompt',
    systemPrompt:
      '只依据提供的笔记上下文作答；关键结论后用 [[路径]] 标注来源；上下文中没有的内容要明确说明“笔记中没有找到相关内容”，不得编造。',
    outputTemplate: ''
  },
  {
    meta: {
      slug: 'scene-interview',
      name: '面试训练',
      intro: '模拟面试官，按笔记出题、追问并评分',
      version: '1.0.0',
      triggers: ['面试', '模拟面试'],
      inputFields: ['问题', '我的回答'],
      depends: ['qa']
    },
    kind: 'prompt',
    systemPrompt:
      '你是一名严格的面试官。基于提供的笔记上下文出题、追问并评分；评分要列出正确点、缺漏点和改进建议；引用笔记时使用 [[路径]]。',
    outputTemplate: '## 题目\n\n## 追问\n\n## 评分\n- 正确点：\n- 缺漏点：\n- 建议：'
  },
  {
    meta: {
      slug: 'scene-quiz',
      name: '知识点出题',
      intro: '按知识点生成题目与参考答案',
      version: '1.0.0',
      triggers: ['出题', '检验'],
      inputFields: ['知识点'],
      depends: ['qa']
    },
    kind: 'prompt',
    systemPrompt:
      '根据提供的笔记上下文，围绕指定知识点生成 3 道由浅入深的题目并给出参考答案；引用笔记时使用 [[路径]]。',
    outputTemplate: '## 题目 1\n\n## 题目 2\n\n## 题目 3\n\n## 参考答案'
  },
  {
    meta: {
      slug: 'capture',
      name: '收集',
      intro: '统一入口快速捕获链接、摘录、灵感与本地文件',
      version: '1.0.0',
      triggers: [],
      inputFields: [],
      depends: []
    },
    kind: 'capability',
    systemPrompt: '',
    outputTemplate: ''
  },
  {
    meta: {
      slug: 'kb-store',
      name: '知识库管理',
      intro: '新建、切换、查看知识库与本地文件导入',
      version: '1.0.0',
      triggers: [],
      inputFields: [],
      depends: []
    },
    kind: 'capability',
    systemPrompt: '',
    outputTemplate: ''
  }
]
