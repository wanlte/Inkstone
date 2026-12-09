import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { PluginDetail, PluginSummary } from '../../shared/types'
import {
  buildPluginMarkdown,
  isValidPluginSlug,
  matchPluginTrigger,
  parsePluginMarkdown,
  type ParsedPlugin,
  type PluginMeta,
  type PluginRef,
  type PluginRoute
} from '../../shared/plugin-markdown'
import { BUILTIN_PLUGINS } from '../../shared/plugin-builtins'
import { loadConfig, saveConfig } from '../lib/config'

const PLUGINS_DIR = 'plugins'
const DISABLED_SEGMENT = '.disabled'

interface FilePlugin {
  slug: string
  text: string
  parsed: ParsedPlugin
}

function builtinMetaWithoutSlug(meta: PluginMeta): Omit<PluginMeta, 'slug'> {
  return {
    name: meta.name,
    intro: meta.intro,
    version: meta.version,
    triggers: meta.triggers,
    inputFields: meta.inputFields,
    depends: meta.depends
  }
}

function timestamps(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function readFilePlugins(root: string): Promise<FilePlugin[]> {
  const base = path.join(root, PLUGINS_DIR)
  let entries
  try {
    entries = await readdir(base, { withFileTypes: true })
  } catch {
    return []
  }
  const plugins: FilePlugin[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    try {
      const text = await readFile(path.join(base, entry.name, 'plugin.md'), 'utf8')
      plugins.push({ slug: entry.name, text, parsed: parsePluginMarkdown(text, entry.name) })
    } catch {
      // 目录下没有 plugin.md 时忽略
    }
  }
  return plugins.sort((a, b) =>
    a.parsed.meta.name.localeCompare(b.parsed.meta.name, 'zh-Hans-CN')
  )
}

class PluginService {
  private enabledStates(root: string): Record<string, boolean> {
    return loadConfig().pluginStates?.[root] ?? {}
  }

  async list(root: string): Promise<PluginSummary[]> {
    const states = this.enabledStates(root)
    const builtins: PluginSummary[] = BUILTIN_PLUGINS.map((plugin) => ({
      slug: plugin.meta.slug,
      name: plugin.meta.name,
      intro: plugin.meta.intro,
      version: plugin.meta.version,
      triggers: plugin.meta.triggers,
      inputFields: plugin.meta.inputFields,
      depends: plugin.meta.depends,
      kind: plugin.kind,
      builtin: true,
      enabled: plugin.meta.slug === 'qa' ? true : (states[plugin.meta.slug] ?? true),
      valid: true,
      errors: []
    }))
    const files = await readFilePlugins(root)
    const external: PluginSummary[] = files.map((plugin) => ({
      slug: plugin.slug,
      name: plugin.parsed.meta.name,
      intro: plugin.parsed.meta.intro,
      version: plugin.parsed.meta.version,
      triggers: plugin.parsed.meta.triggers,
      inputFields: plugin.parsed.meta.inputFields,
      depends: plugin.parsed.meta.depends,
      kind: 'prompt',
      builtin: false,
      enabled: states[plugin.slug] ?? true,
      valid: plugin.parsed.errors.length === 0,
      errors: plugin.parsed.errors
    }))
    return [...builtins, ...external]
  }

  async getDetail(root: string, slug: string): Promise<PluginDetail> {
    const summary = await this.findSummary(root, slug)
    if (summary.builtin) {
      const builtin = BUILTIN_PLUGINS.find((plugin) => plugin.meta.slug === slug)
      if (!builtin) throw new Error(`插件不存在：${slug}`)
      return {
        ...summary,
        markdown: buildPluginMarkdown(
          builtinMetaWithoutSlug(builtin.meta),
          builtin.systemPrompt,
          builtin.outputTemplate
        ),
        systemPrompt: builtin.systemPrompt,
        outputTemplate: builtin.outputTemplate,
        relPath: null
      }
    }
    const plugin = (await readFilePlugins(root)).find((item) => item.slug === slug)
    if (!plugin) throw new Error(`插件不存在：${slug}`)
    return {
      ...summary,
      markdown: plugin.text,
      systemPrompt: plugin.parsed.systemPrompt,
      outputTemplate: plugin.parsed.outputTemplate,
      relPath: `${PLUGINS_DIR}/${slug}/plugin.md`
    }
  }

  /** 对话路由：chip 直选优先，其次 /触发词；返回未路由原因便于界面提示 */
  async resolveTrigger(
    root: string,
    text: string,
    selectedSlug?: string | null
  ): Promise<{ route: PluginRoute | null; reason?: string }> {
    const summaries = (await this.list(root)).filter((plugin) => plugin.kind === 'prompt')
    if (selectedSlug) {
      const selected = summaries.find((plugin) => plugin.slug === selectedSlug)
      if (!selected) return { route: null, reason: `插件不存在：${selectedSlug}` }
      const refs: PluginRef[] = [
        { slug: selected.slug, name: selected.name, triggers: selected.triggers }
      ]
      const route = matchPluginTrigger(text, refs, selectedSlug)
      if (!route) return { route: null }
      return this.checkRoutable(summaries, selected, route)
    }
    const refs: PluginRef[] = summaries.map((plugin) => ({
      slug: plugin.slug,
      name: plugin.name,
      triggers: plugin.triggers
    }))
    const route = matchPluginTrigger(text, refs, null)
    if (!route) return { route: null }
    const matched = summaries.find((plugin) => plugin.slug === route.slug)
    if (!matched) return { route: null }
    return this.checkRoutable(summaries, matched, route)
  }

  private checkRoutable(
    summaries: PluginSummary[],
    plugin: PluginSummary,
    route: PluginRoute
  ): { route: PluginRoute | null; reason?: string } {
    if (!plugin.valid) {
      return {
        route: null,
        reason: `插件「${plugin.name}」无效：${plugin.errors.join('；')}`
      }
    }
    if (!plugin.enabled) {
      return { route: null, reason: `插件「${plugin.name}」已停用` }
    }
    for (const dependency of plugin.depends) {
      const target = summaries.find((item) => item.slug === dependency)
      if (!target || !target.enabled || !target.valid) {
        return {
          route: null,
          reason: `依赖插件「${dependency}」未启用或不存在`
        }
      }
    }
    return { route }
  }

  /** 取已启用且可路由插件的系统提示词 */
  async getPrompt(root: string, slug: string): Promise<ParsedPlugin> {
    const summaries = (await this.list(root)).filter((plugin) => plugin.kind === 'prompt')
    const plugin = summaries.find((item) => item.slug === slug)
    if (!plugin) throw new Error(`插件不存在：${slug}`)
    const checked = this.checkRoutable(summaries, plugin, { slug, question: '' })
    if (!checked.route) throw new Error(checked.reason ?? '插件不可用')
    if (plugin.builtin) {
      const builtin = BUILTIN_PLUGINS.find((item) => item.meta.slug === slug)
      if (!builtin) throw new Error(`插件不存在：${slug}`)
      return {
        meta: builtin.meta,
        systemPrompt: builtin.systemPrompt,
        outputTemplate: builtin.outputTemplate,
        errors: []
      }
    }
    const file = (await readFilePlugins(root)).find((item) => item.slug === slug)
    if (!file) throw new Error(`插件不存在：${slug}`)
    return file.parsed
  }

  async create(root: string, markdown: string): Promise<PluginSummary> {
    if (typeof markdown !== 'string' || !markdown.trim()) throw new Error('插件定义不能为空')
    const parsed = parsePluginMarkdown(markdown, '')
    const name = parsed.meta.name.trim()
    if (!name || parsed.errors.includes('缺少插件标题')) {
      throw new Error('插件缺少名称：首行应为「# 插件：名称」')
    }
    if (!isValidPluginSlug(name)) {
      throw new Error('插件名称不合法：只能包含中英文、数字、下划线和连字符，不超过 40 字')
    }
    const builtin = BUILTIN_PLUGINS.find(
      (plugin) => plugin.meta.slug === name || plugin.meta.name === name
    )
    if (builtin) throw new Error('插件名称与内置插件重复，请换一个名称')

    const dir = path.join(root, PLUGINS_DIR, name)
    if (existsSync(dir)) throw new Error(`同名插件已存在：${name}`)
    mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'plugin.md')
    try {
      writeFileSync(file, markdown, { encoding: 'utf8', flag: 'wx' })
    } catch {
      throw new Error(`同名插件已存在：${name}`)
    }
    return {
      slug: name,
      name,
      intro: parsed.meta.intro,
      version: parsed.meta.version,
      triggers: parsed.meta.triggers,
      inputFields: parsed.meta.inputFields,
      depends: parsed.meta.depends,
      kind: 'prompt',
      builtin: false,
      enabled: true,
      valid: parsed.errors.length === 0,
      errors: parsed.errors
    }
  }

  async uninstall(root: string, slug: string): Promise<void> {
    if (BUILTIN_PLUGINS.some((plugin) => plugin.meta.slug === slug)) {
      throw new Error('内置插件不能卸载')
    }
    const dir = path.join(root, PLUGINS_DIR, slug)
    if (!existsSync(dir)) throw new Error(`插件不存在：${slug}`)
    const disabled = path.join(root, PLUGINS_DIR, DISABLED_SEGMENT)
    mkdirSync(disabled, { recursive: true })
    const stamp = timestamps(new Date())
    let target = path.join(disabled, `${slug}-${stamp}`)
    let counter = 1
    while (existsSync(target)) {
      target = path.join(disabled, `${slug}-${stamp}-${counter}`)
      counter += 1
    }
    renameSync(dir, target)
  }

  async toggle(root: string, slug: string, enabled: boolean): Promise<void> {
    const summaries = await this.list(root)
    if (!summaries.some((plugin) => plugin.slug === slug)) {
      throw new Error(`插件不存在：${slug}`)
    }
    if (slug === 'qa' && !enabled) throw new Error('默认问答插件不能停用')
    const config = loadConfig()
    const states = { ...(config.pluginStates ?? {}) }
    states[root] = { ...(states[root] ?? {}), [slug]: enabled }
    saveConfig({ ...config, pluginStates: states })
  }

  private async findSummary(root: string, slug: string): Promise<PluginSummary> {
    const summary = (await this.list(root)).find((plugin) => plugin.slug === slug)
    if (!summary) throw new Error(`插件不存在：${slug}`)
    return summary
  }
}

export const pluginService = new PluginService()
