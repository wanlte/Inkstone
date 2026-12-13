import { expect, it } from 'vitest'
import {
  parseCsv, toCsv, csvToMarkdown, markdownTableToRows, decodeCsvBytes
} from '../src/shared/csv-md'

it('RFC 4180：字段含逗号、引号、换行', () => {
  const rows = parseCsv('name,note\r\n"张三","他说""你好"",\n第二行"\r\n')
  expect(rows).toEqual([
    ['name', 'note'],
    ['张三', '他说"你好",\n第二行']
  ])
  expect(toCsv([['a,b'], ['c"d']])).toContain('"a,b"')
  expect(toCsv([['a,b'], ['c"d']])).toContain('"c""d"')
})

it('md 表格转义竖线与换行；往返一致', () => {
  const md = csvToMarkdown([['列 1', '列 2'], ['a|b', 'x\ny']])
  expect(md).toContain('a\\|b')
  expect(md).toContain('x<br>y')
  expect(markdownTableToRows(md)).toEqual([['列 1', '列 2'], ['a|b', 'x\ny']])
})

it('编码探测：UTF-8 BOM 与 GBK', () => {
  expect(decodeCsvBytes(new Uint8Array([0xEF, 0xBB, 0xBF, 0x61]))).toBe('a')
  expect(decodeCsvBytes(new Uint8Array([0xD6, 0xD0, 0xCE, 0xC4]))).toBe('中文')
})
