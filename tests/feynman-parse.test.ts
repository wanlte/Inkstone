import { expect, it } from 'vitest'
import { parseFeynmanResult } from '../src/main/services/feynman-service'

it('解析代码块包裹的复述点评', () => {
  const raw =
    '```json\n{"gaps":["漏了快速恢复"," "],"feedback":"讲对了慢启动","appendix":"## 复述补充\\n快速恢复……"}\n```'
  const result = parseFeynmanResult(raw)
  expect(result.gaps).toEqual(['漏了快速恢复'])
  expect(result.feedback).toBe('讲对了慢启动')
  expect(result.appendix.startsWith('## 复述补充')).toBe(true)
})

it('缺 appendix 或非 JSON 抛错', () => {
  expect(() => parseFeynmanResult('{"gaps":[],"feedback":"ok"}')).toThrow('补充内容为空')
  expect(() => parseFeynmanResult('抱歉')).toThrow('无法解析')
})
