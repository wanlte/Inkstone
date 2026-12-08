import { describe, expect, it } from 'vitest'
import {
  LOG_MARKER,
  appendToLog,
  pairChatTurns,
  serializeLogChat,
  serializeLogQuiz,
  parseLog,
  type LogChatEntry,
  type LogQuizEntry
} from '../src/shared/learning-log'

describe('学习日志序列化与解析', () => {
  it('聊天条目折叠换行并可往返解析', () => {
    const block = serializeLogChat({
      time: '2026-12-08 14:32',
      nodeTitle: 'TCP 拥塞控制',
      question: '慢启动为什么\n会结束？',
      answer: '因为到达阈值。'
    })
    expect(block).toContain('## 2026-12-08 14:32 ｜ 节点：TCP 拥塞控制')
    expect(block).toContain('**问**：慢启动为什么 会结束？')

    const text = appendToLog(null, [block], '计算机网络')
    expect(text.trimStart().startsWith(LOG_MARKER)).toBe(true)
    expect(text).toContain('# 学习日志：计算机网络')

    const entries = parseLog(text)
    expect(entries).toHaveLength(1)
    const entry = entries?.[0] as LogChatEntry
    expect(entry).toMatchObject({
      time: '2026-12-08 14:32',
      nodeTitle: 'TCP 拥塞控制',
      question: '慢启动为什么 会结束？',
      answer: '因为到达阈值。'
    })
  })

  it('检验条目带得分与逐题结论', () => {
    const block = serializeLogQuiz({
      time: '2026-12-08 15:02',
      nodeTitle: 'TCP 拥塞控制',
      total: 3,
      correct: 1,
      partial: 1,
      wrong: 1,
      lines: [
        { question: '快重传是什么？', verdict: 'correct' },
        { question: '快速恢复怎么工作？', verdict: 'partial' },
        { question: '拥塞窗口怎么变化？', verdict: 'wrong' }
      ]
    })
    expect(block).toContain('得分 1/3（部分对 1）')

    const text = appendToLog(null, [block], '计算机网络')
    const entries = parseLog(text)
    expect(entries).toHaveLength(1)
    const entry = entries?.[0] as LogQuizEntry
    expect(entry).toMatchObject({ total: 3, correct: 1, partial: 1, wrong: 1 })
    expect(entry.lines.map((line) => line.verdict)).toEqual(['correct', 'partial', 'wrong'])
  })

  it('追加时保留既有内容', () => {
    const first = appendToLog(
      null,
      [serializeLogChat({ time: 't1', nodeTitle: 'A', question: 'q1', answer: 'a1' })],
      '范围'
    )
    const second = appendToLog(
      first,
      [serializeLogChat({ time: 't2', nodeTitle: 'B', question: 'q2', answer: 'a2' })],
      '范围'
    )
    expect(second).toContain('t1')
    expect(second).toContain('t2')
    expect(parseLog(second)).toHaveLength(2)
  })

  it('非本应用格式的文件拒绝写入', () => {
    expect(() => appendToLog('# 手写日志\n内容', ['x'], '范围')).toThrow('非本应用格式')
  })

  it('无标记的文本解析返回 null', () => {
    expect(parseLog('# 普通笔记')).toBeNull()
  })
})

describe('pairChatTurns', () => {
  it('只配对有效的问答轮次', () => {
    const turns = pairChatTurns([
      { role: 'assistant', content: '先检验一下：什么是快重传？' },
      { role: 'user', content: '收到三个重复 ACK 时……' },
      { role: 'assistant', content: '答对了关键点' },
      { role: 'user', content: '那快速恢复呢？' },
      { role: 'assistant', content: '' }
    ])
    expect(turns).toEqual([{ question: '收到三个重复 ACK 时……', answer: '答对了关键点' }])
  })
})
