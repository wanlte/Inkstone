import type {
  AiGradeRequest,
  AiQuizRequest,
  AiUsageKind,
  QuizGrade,
  QuizQuestion,
  QuizVerdict
} from '../../shared/types'
import { extractApiError, type AiChatConfig } from './ai-service'
import { collectChatContext } from './context-service'
import { recordRawUsage } from './usage-service'
import { formatContextNotes } from '../../shared/ai-context'

const REQUEST_TIMEOUT_MS = 180000
const MAX_QUIZ_QUESTIONS = 5

const QUIZ_SYSTEM_PROMPT = `你是「本地知识库」应用里的学习教练，负责根据教材出检验题。

要求：
1. 只考察给出的教材内容，不出教材之外的事实。
2. 出 3-5 道简答题，覆盖从概念理解到应用，由浅入深；不要选择题。
3. 每题给出参考答案（2-3 句），以及可选的关联笔记路径（只能从给出的笔记路径里选）。
4. 全部使用简体中文。
5. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"questions":[{"question":"问题","referenceAnswer":"参考答案","notePath":"可选笔记路径"}]}`

const GRADE_SYSTEM_PROMPT = `你是严格的阅卷员。根据问题与参考答案判断学生的作答。

要求：
1. verdict 只能是 correct（关键点齐全）、partial（部分正确或遗漏要点）、wrong（核心错误）。
2. feedback 先肯定答对的部分，再指出遗漏或错误，一两句。
3. missing 列出遗漏的关键点（0-3 条）。
4. 全部使用简体中文。
5. 只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。

JSON 结构：
{"verdict":"correct|partial|wrong","feedback":"点评","missing":["遗漏点"]}`

export async function callJson(
  config: AiChatConfig,
  system: string,
  user: string,
  maxTokens: number,
  kind: AiUsageKind
): Promise<string> {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      stream: false,
      temperature: 0.3,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const apiMessage = extractApiError(text)
    throw new Error(`DeepSeek 请求失败（${response.status}）：${apiMessage || text.slice(0, 200)}`)
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: unknown
  }
  recordRawUsage(kind, config.model, payload.usage)
  return payload.choices?.[0]?.message?.content ?? ''
}

export function sliceJson(raw: string): string {
  const text = raw.trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return ''
  return text.slice(start, end + 1)
}

export function parseQuizQuestions(raw: string): QuizQuestion[] {
  const jsonText = sliceJson(raw)
  if (!jsonText) throw new Error('AI 没有返回有效题目，请重试')

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('AI 返回的题目 JSON 解析失败，请重试')
  }

  const record = parsed as Record<string, unknown>
  const list = Array.isArray(record.questions) ? record.questions : []
  const questions: QuizQuestion[] = []

  for (const item of list) {
    if (questions.length >= MAX_QUIZ_QUESTIONS) break
    if (typeof item !== 'object' || item === null) continue
    const itemRecord = item as Record<string, unknown>
    const question = typeof itemRecord.question === 'string' ? itemRecord.question.trim() : ''
    const referenceAnswer =
      typeof itemRecord.referenceAnswer === 'string' ? itemRecord.referenceAnswer.trim() : ''
    if (!question || !referenceAnswer) continue
    const notePath =
      typeof itemRecord.notePath === 'string' && itemRecord.notePath.trim()
        ? itemRecord.notePath.trim()
        : undefined
    questions.push({
      id: `q${questions.length + 1}`,
      question,
      referenceAnswer,
      ...(notePath ? { notePath } : {})
    })
  }

  if (questions.length === 0) throw new Error('AI 没有返回有效题目，请重试')
  return questions
}

export function parseQuizGrade(raw: string): QuizGrade {
  const jsonText = sliceJson(raw)
  if (!jsonText) throw new Error('AI 返回的判卷结果无法解析，请重试')

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('AI 返回的判卷结果无法解析，请重试')
  }

  const record = parsed as Record<string, unknown>
  const verdict: QuizVerdict =
    record.verdict === 'correct' || record.verdict === 'partial' || record.verdict === 'wrong'
      ? record.verdict
      : 'partial'
  const feedback =
    typeof record.feedback === 'string' && record.feedback.trim()
      ? record.feedback.trim()
      : '（AI 未给出反馈）'
  const missing = Array.isArray(record.missing)
    ? record.missing
        .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        .map((item) => item.trim())
    : []

  return { verdict, feedback, missing }
}

export async function generateQuiz(
  config: AiChatConfig,
  request: AiQuizRequest
): Promise<QuizQuestion[]> {
  const notes = await collectChatContext(
    request.scopeDir,
    request.node,
    request.node.checkQuestion ?? request.node.title
  )
  if (notes.length === 0) throw new Error('该范围内没有笔记，无法出题')

  const raw = await callJson(
    config,
    QUIZ_SYSTEM_PROMPT,
    `学习节点：${request.node.title}\n\n教材：\n${formatContextNotes(notes)}`,
    2000,
    'quiz'
  )
  return parseQuizQuestions(raw)
}

export async function gradeQuiz(
  config: AiChatConfig,
  request: AiGradeRequest
): Promise<QuizGrade> {
  const raw = await callJson(
    config,
    GRADE_SYSTEM_PROMPT,
    `学习节点：${request.nodeTitle || '（未命名）'}\n\n问题：${request.question}\n\n参考答案：${request.referenceAnswer}\n\n学生作答：${request.answer}`,
    800,
    'grade'
  )
  return parseQuizGrade(raw)
}
