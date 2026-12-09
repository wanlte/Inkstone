import { describe, expect, it } from 'vitest'
import { BUILTIN_PLUGINS } from '../src/shared/plugin-builtins'
import { buildPluginMarkdown, parsePluginMarkdown } from '../src/shared/plugin-markdown'

describe('BUILTIN_PLUGINS', () => {
  it('内置插件元数据完整且 slug 唯一', () => {
    const slugs = new Set<string>()
    for (const plugin of BUILTIN_PLUGINS) {
      expect(plugin.meta.slug).toBeTruthy()
      expect(plugin.meta.name).toBeTruthy()
      expect(plugin.meta.intro).toBeTruthy()
      expect(slugs.has(plugin.meta.slug)).toBe(false)
      slugs.add(plugin.meta.slug)
    }
    expect([...slugs]).toEqual(
      expect.arrayContaining(['qa', 'scene-interview', 'scene-quiz', 'capture', 'kb-store'])
    )
  })

  it('prompt 型内置插件可 build/parse 往返', () => {
    for (const plugin of BUILTIN_PLUGINS.filter((item) => item.kind === 'prompt')) {
      const text = buildPluginMarkdown(plugin.meta, plugin.systemPrompt, plugin.outputTemplate)
      const parsed = parsePluginMarkdown(text, plugin.meta.slug)
      expect(parsed.errors).toEqual([])
      expect(parsed.meta.name).toBe(plugin.meta.name)
      expect(parsed.systemPrompt).toBe(plugin.systemPrompt)
      expect(parsed.outputTemplate).toBe(plugin.outputTemplate)
    }
  })
})
