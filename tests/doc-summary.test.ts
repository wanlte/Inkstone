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
