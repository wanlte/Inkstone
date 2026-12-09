export interface TemplateVars {
  title: string
  date: string
  time: string
}

const VARIABLE_RE = /\{\{\s*(title|date|time)\s*\}\}/g

export function applyTemplate(content: string, vars: TemplateVars): string {
  return content.replace(VARIABLE_RE, (_match, key: string) => {
    if (key === 'title') return vars.title
    if (key === 'date') return vars.date
    return vars.time
  })
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

export function templateVars(title: string, at = new Date()): TemplateVars {
  const date = `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`
  const time = `${pad2(at.getHours())}:${pad2(at.getMinutes())}`
  return { title, date, time }
}
