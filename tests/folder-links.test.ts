import { describe, expect, it } from 'vitest'
import {
  applyFolderLinkEdits,
  linkTargetFor,
  parseFolderLinkEdges,
  type FolderLinkEdit
} from '../src/shared/folder-links'

const edit = (to: string, title: string, reason = '', target = title): FolderLinkEdit => ({
  to,
  title,
  target,
  reason
})

describe('linkTargetFor', () => {
  it('标题唯一时使用文件名', () => {
    expect(linkTargetFor('笔记/操作系统.md', ['笔记/操作系统.md', '笔记/网络.md'])).toBe('操作系统')
  })

  it('同名笔记跨目录时使用完整相对路径（不含扩展名）', () => {
    expect(
      linkTargetFor('b/操作系统.md', ['a/操作系统.md', 'b/操作系统.md', '网络.md'])
    ).toBe('b/操作系统')
  })
})

describe('parseFolderLinkEdges', () => {
  const valid = new Set(['a.md', 'b.md', 'c.md'])

  it('从带说明文字的 JSON 中解析合法边', () => {
    const raw = '结果如下：\n{"links":[{"from":"a.md","to":"b.md","reason":"同属进程管理"}]}\n'
    expect(parseFolderLinkEdges(raw, valid)).toEqual([
      { from: 'a.md', to: 'b.md', reason: '同属进程管理' }
    ])
  })

  it('过滤不存在的路径、自链接与重复边', () => {
    const raw = JSON.stringify({
      links: [
        { from: 'a.md', to: 'a.md', reason: '自链' },
        { from: 'a.md', to: 'x.md', reason: '不存在' },
        { from: 'a.md', to: 'b.md', reason: '一' },
        { from: 'a.md', to: 'b.md', reason: '二' }
      ]
    })
    expect(parseFolderLinkEdges(raw, valid)).toEqual([{ from: 'a.md', to: 'b.md', reason: '一' }])
  })

  it('按上限截断', () => {
    const links = Array.from({ length: 10 }, () => ({ from: 'a.md', to: 'b.md' }))
    expect(parseFolderLinkEdges(JSON.stringify({ links }), valid, 3)).toHaveLength(1)
    const distinct = [
      { from: 'a.md', to: 'b.md' },
      { from: 'b.md', to: 'a.md' },
      { from: 'b.md', to: 'c.md' }
    ]
    expect(parseFolderLinkEdges(JSON.stringify({ links: distinct }), valid, 2)).toHaveLength(2)
  })

  it('非法 JSON 返回空数组', () => {
    expect(parseFolderLinkEdges('not json', valid)).toEqual([])
    expect(parseFolderLinkEdges('', valid)).toEqual([])
  })
})

describe('applyFolderLinkEdits', () => {
  it('正文首次提到标题时做内联替换', () => {
    const result = applyFolderLinkEdits('今天复习操作系统。', [edit('操作系统.md', '操作系统')])
    expect(result.content).toBe('今天复习[[操作系统]]。')
    expect(result.applied).toEqual([{ to: '操作系统.md', kind: 'inline' }])
  })

  it('正文未提及时追加到「相关笔记」小节', () => {
    const result = applyFolderLinkEdits('# 进程\n\n内容。', [
      edit('操作系统.md', '操作系统', '同属基础课')
    ])
    expect(result.content).toContain('## 相关笔记')
    expect(result.content).toContain('- [[操作系统]]：同属基础课')
    expect(result.applied).toEqual([{ to: '操作系统.md', kind: 'related' }])
  })

  it('已有「相关笔记」小节时插入到小节内，不新建标题', () => {
    const content = '# 进程\n\n## 相关笔记\n\n- [[网络]]\n\n## 其他\n\n尾部'
    const result = applyFolderLinkEdits(content, [edit('操作系统.md', '操作系统')])
    expect(result.content.indexOf('[[操作系统]]')).toBeLessThan(result.content.indexOf('## 其他'))
    expect(result.content.match(/## 相关笔记/g)).toHaveLength(1)
  })

  it('目标已存在链接时跳过', () => {
    const content = '参见 [[操作系统]]。'
    const result = applyFolderLinkEdits(content, [edit('操作系统.md', '操作系统')])
    expect(result.content).toBe(content)
    expect(result.applied).toEqual([])
  })

  it('带目录的既有链接也算已链接', () => {
    const content = '参见 [[笔记/操作系统|OS]]。'
    const result = applyFolderLinkEdits(content, [edit('操作系统.md', '操作系统')])
    expect(result.applied).toEqual([])
  })

  it('标题只出现在行内代码时不内联，改为相关笔记', () => {
    const content = '术语 `操作系统` 指系统软件。'
    const result = applyFolderLinkEdits(content, [edit('操作系统.md', '操作系统')])
    expect(result.applied).toEqual([{ to: '操作系统.md', kind: 'related' }])
  })

  it('同批次多条编辑依次生效且不重复链接同一目标', () => {
    const content = '先讲进程，再讲线程。'
    const result = applyFolderLinkEdits(content, [
      edit('进程.md', '进程'),
      edit('线程.md', '线程'),
      edit('进程.md', '进程')
    ])
    expect(result.content).toContain('[[进程]]')
    expect(result.content).toContain('[[线程]]')
    expect(result.applied.map((item) => item.kind)).toEqual(['inline', 'inline'])
  })
})
