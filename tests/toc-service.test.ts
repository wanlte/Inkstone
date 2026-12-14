import { expect, it, vi } from 'vitest'
import { generateToc } from '../src/main/services/toc-service'

it('分段调用 + json_object + 解析 items', async () => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify({ items: [{ title: '概述', level: 1, sourceTitle: '引言' }] }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 }
    })
  }))
  vi.stubGlobal('fetch', fetchMock)
  const result = await generateToc(
    { apiKey: 'k', baseUrl: 'https://example.com', model: 'deepseek-flash' },
    'x'.repeat(30),
    20
  )
  expect(result.calls).toBe(2)
  expect(result.items).toHaveLength(2)
  const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as Record<string, unknown>
  expect(body.response_format).toEqual({ type: 'json_object' })
  expect(body.model).toBe('deepseek-flash')
  vi.unstubAllGlobals()
})

it('非 2xx 抛错并带出 API 原因', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, text: async () => 'bad key' })))
  await expect(generateToc({ apiKey: 'k', baseUrl: 'https://x', model: 'm' }, 'abc')).rejects.toThrow('bad key')
  vi.unstubAllGlobals()
})
