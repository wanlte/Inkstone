import { describe, expect, it } from 'vitest'
import type { LearningPath } from '../src/shared/types'
import {
  PROGRESS_FILE,
  PROGRESS_MARKER,
  buildProgressDigest,
  buildProgressFromPath,
  completedNodeIds,
  firstPendingNode,
  mergeDone,
  parseProgress,
  progressToPath,
  serializeProgress,
  type LearningProgress
} from '../src/shared/progress'

function sampleProgress(): LearningProgress {
  return {
    scopeDir: '笔记',
    title: '项目入门',
    summary: '两句话概述',
    stages: [
      {
        name: '基础',
        goal: '先看全貌',
        entries: [
          { title: '链接示例', notePath: '笔记/链接示例.md', done: true },
          { title: '欢迎', notePath: '欢迎.md', done: false }
        ]
      },
      {
        name: '进阶',
        goal: '',
        entries: [{ title: '无路径节点', notePath: '', done: false }]
      }
    ]
  }
}

function samplePath(): LearningPath {
  return {
    title: '项目入门',
    summary: '概览',
    stages: [
      {
        name: '基础',
        goal: '先看全貌',
        nodes: [
          { id: 'custom-a', title: '链接示例', notePath: '笔记/链接示例.md', why: '' },
          { id: 'custom-b', title: '欢迎', notePath: '欢迎.md', why: '' }
        ]
      }
    ]
  }
}

describe('progress 序列化与解析', () => {
  it('往返保持阶段、目标、路径与勾选', () => {
    const original = sampleProgress()
    const parsed = parseProgress(serializeProgress(original))
    expect(parsed).not.toBeNull()
    expect(parsed).toEqual(original)
  })

  it('文件带 marker 且不以它开头时返回 null', () => {
    expect(parseProgress('普通笔记内容')).toBeNull()
    expect(parseProgress(`# 学习进度\n${PROGRESS_MARKER}`)).toBeNull()
  })

  it('根目录范围往返为空字符串', () => {
    const progress = { ...sampleProgress(), scopeDir: '' }
    expect(parseProgress(serializeProgress(progress))?.scopeDir).toBe('')
  })

  it('没有阶段时返回 null', () => {
    expect(parseProgress(`${PROGRESS_MARKER}\n# 学习进度：空`)).toBeNull()
  })
})

describe('progressToPath 与完成集', () => {
  it('生成稳定的 s{n}n{n} id 并回填完成集', () => {
    const progress = sampleProgress()
    const pathData = progressToPath(progress)
    expect(pathData.stages[0].nodes[0].id).toBe('s1n1')
    expect(pathData.stages[1].nodes[0].id).toBe('s2n1')
    expect(completedNodeIds(progress)).toEqual(['s1n1'])
  })

  it('buildProgressFromPath 按完成集标记 done', () => {
    const progress = buildProgressFromPath(samplePath(), '笔记', new Set(['custom-b']))
    expect(progress.stages[0].entries.map((item) => item.done)).toEqual([false, true])
    expect(PROGRESS_FILE).toBe('学习进度.md')
  })
})

describe('mergeDone', () => {
  it('按 notePath 优先、title 兜底保留旧勾选', () => {
    const next: LearningProgress = {
      scopeDir: '',
      title: '新路径',
      summary: '',
      stages: [
        {
          name: '阶段',
          goal: '',
          entries: [
            { title: '改名后的标题', notePath: 'a.md', done: false },
            { title: '旧标题', notePath: 'b.md', done: false },
            { title: '新节点', notePath: '', done: false }
          ]
        }
      ]
    }
    const prev: LearningProgress = {
      scopeDir: '',
      title: '旧路径',
      summary: '',
      stages: [
        {
          name: '阶段',
          goal: '',
          entries: [
            { title: '旧标题', notePath: 'a.md', done: true },
            { title: '旧标题', notePath: '其它.md', done: true }
          ]
        }
      ]
    }

    const merged = mergeDone(next, prev)
    expect(merged.stages[0].entries.map((item) => item.done)).toEqual([true, true, false])
  })

  it('没有旧进度时原样返回', () => {
    const next = sampleProgress()
    expect(mergeDone(next, null)).toBe(next)
  })
})

describe('buildProgressDigest', () => {
  it('拼接完成与未完成标题', () => {
    expect(buildProgressDigest(sampleProgress())).toBe(
      '已完成 1/3：链接示例；未完成：欢迎、无路径节点'
    )
  })

  it('超过标题上限时截断并计数', () => {
    const progress: LearningProgress = {
      scopeDir: '',
      title: '',
      summary: '',
      stages: [
        {
          name: '阶段',
          goal: '',
          entries: Array.from({ length: 5 }, (_, index) => ({
            title: `节${index}`,
            notePath: `n${index}.md`,
            done: false
          }))
        }
      ]
    }
    expect(buildProgressDigest(progress, 2)).toBe(
      '已完成 0/5：（无）；未完成：节0、节1 等 5 个'
    )
  })

  it('全部完成时未完成显示（无）', () => {
    const progress = sampleProgress()
    for (const stage of progress.stages) {
      for (const entry of stage.entries) entry.done = true
    }
    expect(buildProgressDigest(progress)).toBe(
      '已完成 3/3：链接示例、欢迎、无路径节点；未完成：（无）'
    )
  })

  it('null 或空进度返回空串', () => {
    expect(buildProgressDigest(null)).toBe('')
    expect(
      buildProgressDigest({ scopeDir: '', title: '', summary: '', stages: [] })
    ).toBe('')
  })
})

describe('firstPendingNode', () => {
  it('按阶段顺序返回首个未完成节点', () => {
    const pathData: LearningPath = {
      title: 't',
      summary: '',
      stages: [
        {
          name: 'S1',
          goal: '',
          nodes: [
            { id: 's1n1', title: 'a', notePath: '', why: '' },
            { id: 's1n2', title: 'b', notePath: '', why: '' }
          ]
        },
        { name: 'S2', goal: '', nodes: [{ id: 's2n1', title: 'c', notePath: '', why: '' }] }
      ]
    }
    expect(firstPendingNode(pathData, new Set(['s1n1']))?.node.id).toBe('s1n2')
    expect(firstPendingNode(pathData, new Set(['s1n1', 's1n2', 's2n1']))).toBeNull()
  })
})
