export interface PluginMeta {
  slug: string
  name: string
  intro: string
  version: string
  triggers: string[]
  inputFields: string[]
  depends: string[]
}

export interface ParsedPlugin {
  meta: PluginMeta
  systemPrompt: string
  outputTemplate: string
  errors: string[]
}

export interface PluginRef {
  slug: string
  name: string
  triggers: string[]
}

export interface PluginRoute {
  slug: string
  question: string
}

const TITLE_RE = /^#[ \t]+插件[：:][ \t]*(.*)$/
const META_RE = /^-[ \t]*([^：:]+)[：:][ \t]*(.*)$/
const SECTION_RE = /^##[ \t]+(.+?)[ \t]*$/
const TRIGGER_INPUT_RE = /^[/／]([^/\s／]+)(?:[ \t]+([\s\S]*))?$/
const SLUG_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,39}$/u

const PROMPT_SECTION = '系统提示词'
const TEMPLATE_SECTION = '输出模板'
const KNOWN_SECTIONS = new Set([PROMPT_SECTION, TEMPLATE_SECTION])

function splitList(value: string): string[] {
  return value
    .split(/[,，、;；]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function parsePluginMarkdown(text: string, slug: string): ParsedPlugin {
  const errors: string[] = []
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let index = 0
  while (index < lines.length && lines[index].trim() === '') index += 1

  let name = ''
  const title = lines[index]?.match(TITLE_RE)
  if (title) {
    name = title[1].trim()
    index += 1
  }
  if (!name) errors.push('缺少插件标题')

  const metaValues = new Map<string, string>()
  const sections = new Map<string, string[]>()
  let currentSection: string | null = null

  for (; index < lines.length; index += 1) {
    const line = lines[index]
    const heading = line.match(SECTION_RE)
    if (heading && KNOWN_SECTIONS.has(heading[1].trim())) {
      currentSection = heading[1].trim()
      if (!sections.has(currentSection)) sections.set(currentSection, [])
      continue
    }
    if (currentSection !== null) {
      sections.get(currentSection)?.push(line)
      continue
    }
    const meta = line.match(META_RE)
    if (meta) metaValues.set(meta[1].trim().toLowerCase(), meta[2].trim())
  }

  const readMeta = (...keys: string[]): string => {
    for (const key of keys) {
      const value = metaValues.get(key.toLowerCase())
      if (value !== undefined) return value
    }
    return ''
  }

  const triggers = splitList(readMeta('触发词', 'triggers'))
  const inputFields = splitList(readMeta('输入字段', 'input-fields', 'inputfields'))
  const systemPrompt = (sections.get(PROMPT_SECTION) ?? []).join('\n').trim()
  const outputTemplate = (sections.get(TEMPLATE_SECTION) ?? []).join('\n').trim()

  if (triggers.length === 0) errors.push('缺少触发词')
  if (!systemPrompt) errors.push('缺少系统提示词')

  return {
    meta: {
      slug,
      name: name || slug,
      intro: readMeta('介绍', 'intro'),
      version: readMeta('版本', 'version') || '0.1.0',
      triggers,
      inputFields,
      depends: splitList(readMeta('依赖', 'depends'))
    },
    systemPrompt,
    outputTemplate,
    errors
  }
}

export function buildPluginMarkdown(
  meta: Omit<PluginMeta, 'slug'>,
  systemPrompt: string,
  outputTemplate: string
): string {
  const lines = [
    `# 插件：${meta.name}`,
    '',
    `- 介绍：${meta.intro}`,
    `- 版本：${meta.version || '0.1.0'}`,
    `- 触发词：${meta.triggers.join('，')}`,
    `- 输入字段：${meta.inputFields.join('，')}`,
    `- 依赖：${meta.depends.join('，')}`,
    '',
    `## ${PROMPT_SECTION}`,
    systemPrompt.trim(),
    '',
    `## ${TEMPLATE_SECTION}`,
    outputTemplate.trim()
  ]
  return `${lines.join('\n')}\n`
}

export function matchPluginTrigger(
  text: string,
  plugins: readonly PluginRef[],
  selectedSlug?: string | null
): PluginRoute | null {
  const trimmed = text.trim()
  if (selectedSlug) {
    const chip = plugins.find((plugin) => plugin.slug === selectedSlug)
    if (chip) return { slug: chip.slug, question: trimmed }
  }
  const match = trimmed.match(TRIGGER_INPUT_RE)
  if (!match) return null
  const token = match[1].toLowerCase()
  const question = (match[2] ?? '').trim()
  const hit = plugins.find((plugin) =>
    plugin.triggers.some((trigger) => trigger.trim().toLowerCase() === token)
  )
  return hit ? { slug: hit.slug, question } : null
}

export function isValidPluginSlug(slug: string): boolean {
  return SLUG_RE.test(slug)
}
