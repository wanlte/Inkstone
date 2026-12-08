import { describe, expect, it } from 'vitest'
import {
  MISTAKE_MARKER,
  buildMixedQuestions,
  cardId,
  dueCards,
  parseMistakeBook,
  serializeMistakeBook,
  upsertMistakeCards,
  type MistakeCard
} from '../src/shared/mistake-book'

function makeCard(overrides: Partial<MistakeCard> = {}): MistakeCard {
  return {
    meta: {
      id: cardId('快速恢复怎么避免回退慢启动？', '笔记/tcp.md'),
      level: 0,
      due: '2026-12-09',
      nodeTitle: 'TCP 拥塞控制',
      notePath: '笔记/tcp.md'
    },
    question: '快速恢复怎么避免回退慢启动？',
    referenceAnswer: '利用重复确认进入快速恢复。',
    userAnswer: '重新慢启动。',
    feedback: '遗漏了阈值调整。',
    verdict: 'wrong',
    created: '2026-12-08',
    ...overrides
  }
}

describe('错题本序列化与解析', () => {
  it('可往返解析', () => {
    const card = makeCard()
    const text = serializeMistakeBook('计算机网络', [card])
    expect(text.trimStart().startsWith(MISTAKE_MARKER)).toBe(true)

    const parsed = parseMistakeBook(text)
    expect(parsed).toHaveLength(1)
    expect(parsed?.[0].meta).toEqual(card.meta)
    expect(parsed?.[0]).toMatchObject({
      question: card.question,
      referenceAnswer: card.referenceAnswer,
      userAnswer: card.userAnswer,
      feedback: card.feedback,
      verdict: 'wrong',
      created: '2026-12-08'
    })
  })

  it('坏元数据的卡片被丢弃，其余保留', () => {
    const text = [
      MISTAKE_MARKER,
      '# 错题本：x',
      '',
      '## 好题',
      '<!-- review {"id":"m1","level":1,"due":"2026-12-10"} -->',
      '- 参考答案：A',
      '- 你的答案：B',
      '- 反馈：F（2026-12-08，partial）',
      '',
      '## 坏题',
      '<!-- review {坏掉的 json} -->',
      '- 参考答案：A',
      ''
    ].join('\n')

    const parsed = parseMistakeBook(text)
    expect(parsed).toHaveLength(1)
    expect(parsed?.[0].question).toBe('好题')
    expect(parsed?.[0].verdict).toBe('partial')
  })

  it('无标记返回 null，非 JSON 元数据被跳过', () => {
    expect(parseMistakeBook('# 普通笔记')).toBeNull()
  })

  it('cardId 稳定且对 notePath 敏感', () => {
    expect(cardId('问题', 'a.md')).toBe(cardId('问题', 'a.md'))
    expect(cardId('问题', 'a.md')).not.toBe(cardId('问题', 'b.md'))
    expect(cardId('问题', 'a.md').startsWith('m')).toBe(true)
  })

  it('upsert 对同 id 覆盖并重置复习状态', () => {
    const original = makeCard({ meta: { ...makeCard().meta, level: 2, due: '2026-12-20' } })
    const existing = serializeMistakeBook('范围', [original])

    const incoming = makeCard({
      meta: { ...makeCard().meta, level: 0, due: '2026-12-09' },
      feedback: '这次还是错。',
      created: '2026-12-08'
    })
    const mergedText = upsertMistakeCards(existing, [incoming], '范围')
    const merged = parseMistakeBook(mergedText)
    expect(merged).toHaveLength(1)
    expect(merged?.[0].meta.level).toBe(0)
    expect(merged?.[0].meta.due).toBe('2026-12-09')
    expect(merged?.[0].feedback).toBe('这次还是错。')
  })

  it('dueCards 返回 due <= 今天 的卡片', () => {
    const dueToday = makeCard({
      meta: { ...makeCard().meta, id: 'm1', due: '2026-12-08' }
    })
    const future = makeCard({
      meta: { ...makeCard().meta, id: 'm2', due: '2026-12-12' }
    })
    const due = dueCards([dueToday, future], '2026-12-08')
    expect(due.map((card) => card.meta.id)).toEqual(['m1'])
  })
})

describe('buildMixedQuestions', () => {
  const mk = (id: string, due: string): MistakeCard => ({
    meta: { id, level: 0, due },
    question: `q-${id}`,
    referenceAnswer: 'a',
    userAnswer: '',
    feedback: '',
    verdict: 'wrong',
    created: '2026-12-01'
  })

  it('到期优先且最多 5 题', () => {
    const cards = [
      mk('m1', '2026-12-20'),
      mk('m2', '2026-12-08'),
      mk('m3', '2026-12-09'),
      mk('m4', '2026-12-10'),
      mk('m5', '2026-12-11'),
      mk('m6', '2026-12-12')
    ]
    const questions = buildMixedQuestions(cards, '2026-12-08')
    expect(questions).toHaveLength(5)
    expect(questions[0].id).toBe('m2')
    expect(questions[1].id).toBe('m3')
  })

  it('无卡片返回空数组', () => {
    expect(buildMixedQuestions([], '2026-12-08')).toEqual([])
  })
})
