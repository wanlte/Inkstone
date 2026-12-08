import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  abortChat,
  chatWithCoach,
  collectScopeNotes,
  parseLearningPath,
  parseNoteDraft,
  streamChat,
  type AiChatConfig
} from '../src/main/services/ai-service'
import { vaultService } from '../src/main/services/vault-service'
import type { AiChatMessage } from '../src/shared/types'

async function startServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void
): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { server, baseUrl: `http://127.0.0.1:${port}` }
}

async function stopServer(server: Server): Promise<void> {
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
}

function configFor(baseUrl: string): AiChatConfig {
  return { apiKey: 'sk-test', baseUrl, model: 'deepseek-chat' }
}

describe('parseLearningPath', () => {
  it('解析代码块包裹的 JSON，并自动补全缺失 id', () => {
    const raw = [
      '```json',
      '{"title":"项目A","summary":"概览",',
      '"stages":[{"name":"入门","goal":"打基础","nodes":[',
      '{"title":"先看全貌","notePath":"a.md","why":"先了解背景","checkQuestion":"它解决什么问题？"}]}]}',
      '```'
    ].join('\n')

    const result = parseLearningPath(raw)
    expect(result.title).toBe('项目A')
    expect(result.stages).toHaveLength(1)
    expect(result.stages[0].nodes[0].id).toBe('s1n1')
    expect(result.stages[0].nodes[0].checkQuestion).toBe('它解决什么问题？')
  })

  it('没有 JSON 时抛出错误', () => {
    expect(() => parseLearningPath('抱歉，我无法生成')).toThrow('不是有效 JSON')
  })

  it('没有有效阶段时抛出错误', () => {
    expect(() => parseLearningPath('{"title":"空路径"}')).toThrow('没有返回有效的学习阶段')
  })
})

describe('parseNoteDraft', () => {
  it('解析代码块包裹的 JSON 提案', () => {
    const raw = [
      '```json',
      '{"summary":"补齐示例","content":"# 标题\\n\\n正文 [[链接]]"}',
      '```'
    ].join('\n')
    const draft = parseNoteDraft(raw)
    expect(draft.summary).toBe('补齐示例')
    expect(draft.content).toContain('[[链接]]')
  })

  it('缺失 content 或没有 JSON 时抛出错误', () => {
    expect(() => parseNoteDraft('{"summary":"没有正文"}')).toThrow('内容无效')
    expect(() => parseNoteDraft('抱歉，无法处理')).toThrow('内容无效')
  })
})

describe('streamChat（本地 mock SSE 服务）', () => {
  it('拼装跨 chunk 的流式增量', async () => {
    const { server, baseUrl } = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"你')
      setTimeout(() => res.write('好"}}]}\n\n'), 10)
      setTimeout(() => {
        res.write('data: [DONE]\n\n')
        res.end()
      }, 20)
    })

    try {
      const deltas: string[] = []
      await streamChat(configFor(baseUrl), [{ role: 'user', content: 'hi' }], (delta) =>
        deltas.push(delta)
      )
      expect(deltas.join('')).toBe('你好')
    } finally {
      await stopServer(server)
    }
  })

  it('非 2xx 时抛出包含服务端信息的错误', async () => {
    const { server, baseUrl } = await startServer((_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'Invalid API Key' } }))
    })

    try {
      await expect(
        streamChat(configFor(baseUrl), [{ role: 'user', content: 'hi' }], () => undefined)
      ).rejects.toThrow('Invalid API Key')
    } finally {
      await stopServer(server)
    }
  })
})

describe('collectScopeNotes', () => {
  beforeAll(async () => {
    await vaultService.open(path.resolve('test-vault'))
  })

  it('按范围读取笔记并保留相对路径', async () => {
    const notes = await collectScopeNotes('笔记')
    const hit = notes.find((note) => note.rel === '笔记/链接示例.md')
    expect(hit).toBeDefined()
    expect(hit?.content).toContain('链接示例')
  })

  it('不存在的范围返回空列表', async () => {
    const notes = await collectScopeNotes('不存在的目录')
    expect(notes).toHaveLength(0)
  })
})

describe('chatWithCoach 来源回传', () => {
  beforeAll(async () => {
    await vaultService.open(path.resolve('test-vault'))
  })

  it('onDone 回传本次使用的教材路径', async () => {
    const { server, baseUrl } = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"好"}}]}\n\n')
      res.write('data: [DONE]\n\n')
      res.end()
    })

    try {
      const sources = await new Promise<string[]>((resolve) => {
        void chatWithCoach(
          configFor(baseUrl),
          {
            requestId: 'req-src',
            scopeDir: '笔记',
            node: { title: '链接示例', notePath: '笔记/链接示例.md' },
            messages: [{ role: 'user', content: '链接示例讲了什么' }]
          },
          { onChunk: () => undefined, onDone: (_aborted, list) => resolve(list ?? []) }
        )
      })
      expect(sources).toContain('笔记/链接示例.md')
    } finally {
      await stopServer(server)
    }
  })
})

describe('chatWithCoach 中止', () => {
  beforeAll(async () => {
    await vaultService.open(path.resolve('test-vault'))
  })

  it('abort 后 onDone 收到 aborted=true', async () => {
    const { server, baseUrl } = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"嗯"}}]}\n\n')
      const timer = setInterval(() => res.write(': keep-alive\n\n'), 50)
      res.on('close', () => clearInterval(timer))
    })

    try {
      const aborted = await new Promise<boolean>((resolve) => {
        void chatWithCoach(
          configFor(baseUrl),
          {
            requestId: 'req-abort',
            scopeDir: '笔记',
            node: { title: '测试节点', notePath: '' },
            messages: [{ role: 'user', content: '你好' }]
          },
          {
            onChunk: () => abortChat('req-abort'),
            onDone: (flag) => resolve(flag)
          }
        )
      })
      expect(aborted).toBe(true)
    } finally {
      await stopServer(server)
    }
  })
})

describe('chatWithCoach 上下文裁剪', () => {
  beforeAll(async () => {
    await vaultService.open(path.resolve('test-vault'))
  })

  it('只发送 system + 最近 20 条历史', async () => {
    let captured: { messages: Array<{ role: string; content: string }> } | null = null

    const { server, baseUrl } = await startServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => {
        body += chunk
      })
      req.on('end', () => {
        captured = JSON.parse(body) as { messages: Array<{ role: string; content: string }> }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write('data: {"choices":[{"delta":{"content":"好"}}]}\n\n')
        res.write('data: [DONE]\n\n')
        res.end()
      })
    })

    try {
      const messages: AiChatMessage[] = Array.from({ length: 25 }, (_, index) => ({
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `m${index}`
      }))
      await new Promise<void>((resolve) => {
        void chatWithCoach(
          configFor(baseUrl),
          {
            requestId: 'req-trim',
            scopeDir: '笔记',
            node: { title: '测试节点', notePath: '' },
            messages
          },
          { onChunk: () => undefined, onDone: () => resolve() }
        )
      })

      const body = captured as { messages: Array<{ role: string; content: string }> } | null
      if (!body) throw new Error('没有捕获到请求体')
      expect(body.messages).toHaveLength(21)
      expect(body.messages[0].role).toBe('system')
      expect(body.messages[0].content).toContain('相关性挑选')
      expect(body.messages[1].content).toBe('m5')
      expect(body.messages[20].content).toBe('m24')
    } finally {
      await stopServer(server)
    }
  })
})
