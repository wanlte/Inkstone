import { describe, expect, it } from 'vitest'
import { parsePluginDraft } from '../src/shared/plugin-draft'
import { parsePluginMarkdown } from '../src/shared/plugin-markdown'
import type { PluginDraftRequest } from '../src/shared/types'

const request: PluginDraftRequest = {
  name: '面试训练',
  scene: '模拟面试官，按知识点追问',
  inputFields: '问题，我的回答',
  expectedOutput: '评分与追问',
  triggers: '面试，模拟'
}

describe('parsePluginDraft', () => {
  it('把 AI 返回的 JSON 组装成可解析的插件定义', () => {
    const raw = [
      '```json',
      JSON.stringify({
        intro: '模拟面试与追问',
        version: '0.2.0',
        triggers: ['面试'],
        inputFields: ['问题', '我的回答'],
        systemPrompt: '你是面试官，依据笔记内容追问。',
        outputTemplate: '## 评分\n## 追问'
      }),
      '```'
    ].join('\n')

    const markdown = parsePluginDraft(raw, request)
    const parsed = parsePluginMarkdown(markdown, request.name)
    expect(parsed.errors).toEqual([])
    expect(parsed.meta).toMatchObject({
      name: '面试训练',
      intro: '模拟面试与追问',
      version: '0.2.0',
      triggers: ['面试'],
      inputFields: ['问题', '我的回答']
    })
    expect(parsed.systemPrompt).toBe('你是面试官，依据笔记内容追问。')
    expect(parsed.outputTemplate).toBe('## 评分\n## 追问')
  })

  it('AI 漏字段时回退到请求里的场景与触发词', () => {
    const markdown = parsePluginDraft('{"systemPrompt":"你是面试官"}', request)
    const parsed = parsePluginMarkdown(markdown, request.name)
    expect(parsed.meta.intro).toBe('模拟面试官，按知识点追问')
    expect(parsed.meta.triggers).toEqual(['面试', '模拟'])
    expect(parsed.meta.inputFields).toEqual(['问题', '我的回答'])
  })

  it('缺少系统提示词时抛出中文错误', () => {
    expect(() => parsePluginDraft('{"intro":"只有介绍"}', request)).toThrow('系统提示词')
  })

  it('非 JSON 输出抛出中文错误', () => {
    expect(() => parsePluginDraft('抱歉，我无法生成', request)).toThrow('无法解析')
  })
})
