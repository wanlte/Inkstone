import { expect, it } from 'vitest'
import { htmlToMarkdown } from '../src/shared/html-to-md'

it('标题 / 段落 / 列表 / 表格 / 加粗 / 转义', () => {
  const html = [
    '<h1>文档标题</h1>',
    '<p>这是<strong>重要</strong>一段。</p>',
    '<ul><li>第一项</li><li>第二项</li></ul>',
    '<table><thead><tr><th>列 A</th><th>列 B</th></tr></thead>',
    '<tbody><tr><td>x|y</td><td>2</td></tr></tbody></table>',
    '<p><img src="media/img1.png" alt="图示" /></p>'
  ].join('')
  const md = htmlToMarkdown(html)
  expect(md).toContain('# 文档标题')
  expect(md).toContain('这是**重要**一段。')
  expect(md).toContain('- 第一项')
  expect(md).toContain('| 列 A | 列 B |')
  expect(md).toContain('x\\|y')
  expect(md).toContain('![图示](media/img1.png)')
})

it('空输入返回空串；忽略 script/style', () => {
  expect(htmlToMarkdown('')).toBe('')
  expect(htmlToMarkdown('<script>alert(1)</script><style>a{}</style><p>正文</p>')).toBe('正文')
})
