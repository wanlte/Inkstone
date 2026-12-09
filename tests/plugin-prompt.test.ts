import { describe, expect, it } from 'vitest'
import {
  buildPluginPromptLayer,
  composeChatSystemPrompt,
  replaceLatestUserQuestion
} from '../src/shared/plugin-prompt'
import type { AiChatMessage } from '../src/shared/types'

describe('buildPluginPromptLayer', () => {
  it('包含插件名、要求与输出模板', () => {
    const layer = buildPluginPromptLayer({
      name: '面试训练',
      systemPrompt: '你是一名严格的面试官。',
      outputTemplate: '## 题目\n## 评分'
    })
    expect(layer).toContain('「面试训练」')
    expect(layer).toContain('你是一名严格的面试官。')
    expect(layer).toContain('输出模板：')
    expect(layer).toContain('## 评分')
  })

  it('没有输出模板时省略模板段', () => {
    const layer = buildPluginPromptLayer({
      name: '问答',
      systemPrompt: '只依据上下文作答。',
      outputTemplate: '   '
    })
    expect(layer).not.toContain('输出模板')
  })
})

describe('composeChatSystemPrompt', () => {
  it('插件层放在基础提示词之前', () => {
    const composed = composeChatSystemPrompt('基础规则', '插件要求')
    expect(composed.indexOf('插件要求')).toBeLessThan(composed.indexOf('基础规则'))
  })

  it('无插件时保持基础提示词', () => {
    expect(composeChatSystemPrompt('基础规则')).toBe('基础规则')
    expect(composeChatSystemPrompt('基础规则', '  ')).toBe('基础规则')
  })
})

describe('replaceLatestUserQuestion', () => {
  const messages: AiChatMessage[] = [
    { role: 'user', content: '旧问题' },
    { role: 'assistant', content: '旧回答' },
    { role: 'user', content: '/面试 最新问题' }
  ]

  it('只替换最后一条用户消息且不修改原数组', () => {
    const next = replaceLatestUserQuestion(messages, '最新问题')
    expect(next[2].content).toBe('最新问题')
    expect(next[0].content).toBe('旧问题')
    expect(messages[2].content).toBe('/面试 最新问题')
  })

  it('问题为空时保持原文', () => {
    const next = replaceLatestUserQuestion(messages, '   ')
    expect(next[2].content).toBe('/面试 最新问题')
  })
})
