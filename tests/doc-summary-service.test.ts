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
