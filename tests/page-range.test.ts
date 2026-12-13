import { expect, it } from 'vitest'
import { parsePageGroups } from '../src/shared/page-range'

it('解析多组范围，输出 0-based 索引分组', () => {
  expect(parsePageGroups('1-3, 5, 8-10', 10)).toEqual([[0, 1, 2], [4], [7, 8, 9]])
})
it('中文逗号与空格可用；越界 / 倒序 / 空串报错', () => {
  expect(parsePageGroups('1，2-3', 5)).toEqual([[0], [1, 2]])
  expect(() => parsePageGroups('3-1', 10)).toThrow('无效')
  expect(() => parsePageGroups('1-99', 10)).toThrow('超出')
  expect(() => parsePageGroups('', 10)).toThrow('请输入页码')
  expect(() => parsePageGroups('a', 10)).toThrow('格式')
})
