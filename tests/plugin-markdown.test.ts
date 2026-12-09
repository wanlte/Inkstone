import { describe, expect, it } from 'vitest'
import {
  buildPluginMarkdown,
  isValidPluginSlug,
  matchPluginTrigger,
  parsePluginMarkdown,
  type PluginMeta
} from '../src/shared/plugin-markdown'

const META: Omit<PluginMeta, 'slug'> = {
  name: '面试训练',
  intro: '模拟面试官',
  version: '0.1.0',
  triggers: ['面试', '模拟面试'],
  inputFields: ['问题', '我的回答'],
  depends: []
}

function sample(): string {
  return buildPluginMarkdown(META, '你是面试官。', '## 题目\n\n## 评分')
}

describe('parsePluginMarkdown', () => {
  it('解析完整定义', () => {
    const parsed = parsePluginMarkdown(sample(), 'scene-interview')
    expect(parsed.errors).toEqual([])
    expect(parsed.meta).toEqual({
      slug: 'scene-interview',
      name: '面试训练',
      intro: '模拟面试官',
      version: '0.1.0',
      triggers: ['面试', '模拟面试'],
      inputFields: ['问题', '我的回答'],
      depends: []
    })
    expect(parsed.systemPrompt).toBe('你是面试官。')
    expect(parsed.outputTemplate).toBe('## 题目\n\n## 评分')
  })

  it('缺少标题与系统提示词时给出错误而不是抛异常', () => {
    const parsed = parsePluginMarkdown('随便一段文字', 'broken')
    expect(parsed.errors.length).toBeGreaterThan(0)
    expect(parsed.meta.name).toBe('broken')
    expect(parsed.systemPrompt).toBe('')
  })

  it('缺少触发词时记为无效', () => {
    const text = sample().replace(/- 触发词：面试，模拟面试\n?/, '')
    const parsed = parsePluginMarkdown(text, 'x')
    expect(parsed.errors).toContain('缺少触发词')
  })

  it('兼容 CRLF 与半角冒号', () => {
    const text = sample().replace(/\n/g, '\r\n').replace('- 介绍：', '- 介绍:')
    const parsed = parsePluginMarkdown(text, 'x')
    expect(parsed.errors).toEqual([])
    expect(parsed.meta.intro).toBe('模拟面试官')
  })

  it('触发词与输入字段支持多种分隔符', () => {
    const text = sample()
      .replace('触发词：面试，模拟面试', '触发词：面试, 模拟面试、追问')
      .replace('输入字段：问题，我的回答', '输入字段：问题;我的回答')
    const parsed = parsePluginMarkdown(text, 'x')
    expect(parsed.meta.triggers).toEqual(['面试', '模拟面试', '追问'])
    expect(parsed.meta.inputFields).toEqual(['问题', '我的回答'])
  })
})

describe('buildPluginMarkdown', () => {
  it('构建结果可被解析回原值', () => {
    const parsed = parsePluginMarkdown(sample(), 'p')
    expect(parsed.meta.name).toBe(META.name)
    expect(parsed.meta.intro).toBe(META.intro)
    expect(parsed.meta.version).toBe(META.version)
    expect(parsed.meta.triggers).toEqual(META.triggers)
    expect(parsed.meta.inputFields).toEqual(META.inputFields)
    expect(parsed.systemPrompt).toBe('你是面试官。')
    expect(parsed.outputTemplate).toBe('## 题目\n\n## 评分')
  })

  it('首行使用规定标题格式', () => {
    expect(sample().split('\n')[0]).toBe('# 插件：面试训练')
  })
})

describe('matchPluginTrigger', () => {
  const plugins = [
    { slug: 'interview', name: '面试训练', triggers: ['面试', '模拟面试'] },
    { slug: 'quiz', name: '出题', triggers: ['出题'] }
  ]

  it('斜杠触发词命中并剥离前缀', () => {
    expect(matchPluginTrigger('/面试 讲讲 Redis 跳跃表', plugins)).toEqual({
      slug: 'interview',
      question: '讲讲 Redis 跳跃表'
    })
  })

  it('全角斜杠同样命中', () => {
    expect(matchPluginTrigger('／模拟面试 我想练习并发', plugins)).toEqual({
      slug: 'interview',
      question: '我想练习并发'
    })
  })

  it('只有触发词没有正文时问题为空串', () => {
    expect(matchPluginTrigger('/出题', plugins)).toEqual({ slug: 'quiz', question: '' })
  })

  it('chip 选择优先于输入前缀', () => {
    expect(matchPluginTrigger('/出题 来一道', plugins, 'interview')).toEqual({
      slug: 'interview',
      question: '/出题 来一道'
    })
  })

  it('无命中返回 null', () => {
    expect(matchPluginTrigger('普通提问', plugins)).toBeNull()
    expect(matchPluginTrigger('/未知 内容', plugins)).toBeNull()
  })

  it('触发词比较不区分大小写', () => {
    const mixed = [{ slug: 'mock', name: 'Mock', triggers: ['Mock'] }]
    expect(matchPluginTrigger('/mock 你好', mixed)).toEqual({ slug: 'mock', question: '你好' })
  })
})

describe('isValidPluginSlug', () => {
  it('接受中英文数字与连字符', () => {
    expect(isValidPluginSlug('scene-interview')).toBe(true)
    expect(isValidPluginSlug('面试训练')).toBe(true)
    expect(isValidPluginSlug('qa_v2')).toBe(true)
  })

  it('拒绝路径字符与空值', () => {
    expect(isValidPluginSlug('')).toBe(false)
    expect(isValidPluginSlug('a/b')).toBe(false)
    expect(isValidPluginSlug('a.b')).toBe(false)
    expect(isValidPluginSlug('a b')).toBe(false)
    expect(isValidPluginSlug('x'.repeat(41))).toBe(false)
  })
})
