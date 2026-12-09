import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ userData: '' }))

vi.mock('electron', () => ({
  app: { getPath: (): string => state.userData }
}))

import { loadConfig } from '../src/main/lib/config'
import { pluginService } from '../src/main/services/plugin-service'

let workDir = ''
let vault = ''

const DEMO = `# 插件：错题讲解
- 介绍：把错题讲透
- 版本：0.2.0
- 触发词：错题, 讲解错题
- 输入字段：题目, 我的答案
- 依赖：qa

## 系统提示词
基于上下文讲解错题。

## 输出模板
## 讲解
`

function writePlugin(slug: string, content: string): void {
  const dir = path.join(vault, 'plugins', slug)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'plugin.md'), content, 'utf8')
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-plugin-'))
  state.userData = path.join(workDir, 'userData')
  mkdirSync(state.userData, { recursive: true })
  vault = path.join(workDir, 'vault')
  mkdirSync(vault, { recursive: true })
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(workDir, { recursive: true, force: true })
})

describe('pluginService.list', () => {
  it('合并内置与文件插件，默认启用', async () => {
    writePlugin('demo', DEMO)
    const list = await pluginService.list(vault)
    const slugs = list.map((plugin) => plugin.slug)
    expect(slugs).toContain('qa')
    expect(slugs).toContain('scene-interview')
    expect(slugs).toContain('scene-quiz')
    expect(slugs).toContain('capture')
    expect(slugs).toContain('kb-store')
    expect(slugs).toContain('demo')

    const demo = list.find((plugin) => plugin.slug === 'demo')
    expect(demo).toMatchObject({
      name: '错题讲解',
      intro: '把错题讲透',
      version: '0.2.0',
      builtin: false,
      enabled: true,
      valid: true,
      kind: 'prompt'
    })
    expect(demo?.triggers).toEqual(['错题', '讲解错题'])
    expect(demo?.depends).toEqual(['qa'])

    const qa = list.find((plugin) => plugin.slug === 'qa')
    expect(qa).toMatchObject({ builtin: true, enabled: true, valid: true, kind: 'prompt' })
    expect(list.find((plugin) => plugin.slug === 'capture')?.kind).toBe('capability')
  })

  it('无效文件插件标记 valid:false 并带原因', async () => {
    writePlugin('broken', '# 插件：坏插件\n\n- 介绍：缺触发词和提示词\n')
    const list = await pluginService.list(vault)
    const broken = list.find((plugin) => plugin.slug === 'broken')
    expect(broken?.valid).toBe(false)
    expect(broken?.errors.join('')).toContain('触发词')
  })

  it('跳过 plugins/.disabled 下的插件', async () => {
    writePlugin('.disabled/old', DEMO)
    const list = await pluginService.list(vault)
    expect(list.map((plugin) => plugin.slug)).not.toContain('old')
  })
})

describe('pluginService.toggle', () => {
  it('停用只写配置，列表随之变化', async () => {
    writePlugin('demo', DEMO)
    await pluginService.toggle(vault, 'demo', false)
    expect(loadConfig().pluginStates?.[vault]?.demo).toBe(false)

    const list = await pluginService.list(vault)
    expect(list.find((plugin) => plugin.slug === 'demo')?.enabled).toBe(false)
  })

  it('qa 不可停用', async () => {
    await expect(pluginService.toggle(vault, 'qa', false)).rejects.toThrow('不能停用')
  })
})

describe('pluginService.resolveTrigger', () => {
  it('命中触发词并剥离前缀', async () => {
    writePlugin('demo', DEMO)
    const result = await pluginService.resolveTrigger(vault, '/错题 这道题为什么错了')
    expect(result.route).toEqual({ slug: 'demo', question: '这道题为什么错了' })
    expect(result.reason).toBeUndefined()
  })

  it('支持全角斜杠与 chip 直选', async () => {
    writePlugin('demo', DEMO)
    const fullWidth = await pluginService.resolveTrigger(vault, '／错题 解释一下')
    expect(fullWidth.route).toEqual({ slug: 'demo', question: '解释一下' })

    const chip = await pluginService.resolveTrigger(vault, '随便一段输入', 'scene-quiz')
    expect(chip.route).toEqual({ slug: 'scene-quiz', question: '随便一段输入' })
  })

  it('普通输入不路由', async () => {
    const result = await pluginService.resolveTrigger(vault, '帮我总结一下笔记')
    expect(result.route).toBeNull()
    expect(result.reason).toBeUndefined()
  })

  it('停用插件不路由并给出原因', async () => {
    writePlugin('demo', DEMO)
    await pluginService.toggle(vault, 'demo', false)
    const result = await pluginService.resolveTrigger(vault, '/错题 解释一下')
    expect(result.route).toBeNull()
    expect(result.reason).toContain('停用')
  })

  it('依赖未启用时不路由', async () => {
    writePlugin(
      'solo',
      '# 插件：独立插件\n- 触发词：独立\n- 依赖：ghost\n\n## 系统提示词\n测试。\n'
    )
    const result = await pluginService.resolveTrigger(vault, '/独立 开始')
    expect(result.route).toBeNull()
    expect(result.reason).toContain('ghost')
  })

  it('无效插件不路由', async () => {
    writePlugin('broken', '# 插件：坏插件\n- 触发词：坏插件\n\n- 介绍：缺提示词\n')
    const result = await pluginService.resolveTrigger(vault, '/坏插件 试试')
    expect(result.route).toBeNull()
    expect(result.reason).toContain('无效')
  })
})

describe('pluginService.create', () => {
  it('写入 plugins/<名称>/plugin.md，同名拒绝覆盖', async () => {
    const summary = await pluginService.create(vault, DEMO)
    expect(summary.slug).toBe('错题讲解')
    const file = path.join(vault, 'plugins', '错题讲解', 'plugin.md')
    expect(readFileSync(file, 'utf8')).toContain('# 插件：错题讲解')
    await expect(pluginService.create(vault, DEMO)).rejects.toThrow('同名')
  })

  it('拒绝非法名称与内置同名', async () => {
    await expect(pluginService.create(vault, '# 插件：a/b\n## 系统提示词\nx\n')).rejects.toThrow(
      '名称'
    )
    const builtinName = DEMO.replace('错题讲解', '默认问答')
    await expect(pluginService.create(vault, builtinName)).rejects.toThrow('内置')
  })
})

describe('pluginService.uninstall', () => {
  it('移入 plugins/.disabled，内置插件拒绝', async () => {
    writePlugin('demo', DEMO)
    await pluginService.uninstall(vault, 'demo')
    expect(existsSync(path.join(vault, 'plugins', 'demo'))).toBe(false)
    const moved = readdirSync(path.join(vault, 'plugins', '.disabled'))
    expect(moved).toHaveLength(1)
    expect(moved[0]).toContain('demo')

    await expect(pluginService.uninstall(vault, 'qa')).rejects.toThrow('内置')
  })
})

describe('pluginService.getPrompt', () => {
  it('返回文件插件的提示词与输出模板', async () => {
    writePlugin('demo', DEMO)
    const prompt = await pluginService.getPrompt(vault, 'demo')
    expect(prompt.meta).toMatchObject({ slug: 'demo', name: '错题讲解' })
    expect(prompt.systemPrompt).toContain('讲解错题')
    expect(prompt.outputTemplate).toContain('## 讲解')
  })

  it('停用或不存在时抛错', async () => {
    await expect(pluginService.getPrompt(vault, 'missing')).rejects.toThrow('不存在')
    writePlugin('demo', DEMO)
    await pluginService.toggle(vault, 'demo', false)
    await expect(pluginService.getPrompt(vault, 'demo')).rejects.toThrow('停用')
  })
})
