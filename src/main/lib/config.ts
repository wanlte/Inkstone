import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { AiKeySource, VaultSession } from '../../shared/types'
import { readEnvFile } from './env-file'

export interface AppConfig {
  lastVault?: string
  recentVaults?: string[]
  vaultSessions?: Record<string, VaultSession>
  pluginStates?: Record<string, Record<string, boolean>>
  deepseekApiKey?: string
  deepseekBaseUrl?: string
}

export interface ResolvedValue {
  value?: string
  source: AiKeySource | null
}

const CONFIG_TEMPLATE: AppConfig = {
  deepseekApiKey: '',
  deepseekBaseUrl: ''
}

export function configPath(): string {
  return path.join(app.getPath('userData'), 'config.json')
}

/** 可手工编辑的 .env 位置：当前工作目录优先，其次用户数据目录 */
export function envFilePaths(): string[] {
  return [
    ...new Set([path.join(process.cwd(), '.env'), path.join(app.getPath('userData'), '.env')])
  ]
}

export function loadConfig(): AppConfig {
  try {
    return JSON.parse(readFileSync(configPath(), 'utf8')) as AppConfig
  } catch {
    return {}
  }
}

export function saveConfig(config: AppConfig): void {
  try {
    mkdirSync(path.dirname(configPath()), { recursive: true })
    writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf8')
  } catch (err) {
    console.error('保存配置失败', err)
  }
}

/** 首次启动落地一份可编辑的配置模板，避免用户找不到配置文件 */
export function ensureConfigFile(): string {
  const file = configPath()
  if (existsSync(file)) return file
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify(CONFIG_TEMPLATE, null, 2)}\n`, 'utf8')
  } catch (err) {
    console.error('创建配置文件失败', err)
  }
  return file
}

function readEnvValues(): Record<string, string> {
  const merged: Record<string, string> = {}
  // 倒序写入，使工作目录的 .env 覆盖用户数据目录的 .env
  for (const file of [...envFilePaths()].reverse()) {
    Object.assign(merged, readEnvFile(file))
  }
  return merged
}

function pickValue(envName: string, stored?: string): ResolvedValue {
  const fromProcess = process.env[envName]?.trim()
  if (fromProcess) return { value: fromProcess, source: 'process' }
  const fromEnvFile = readEnvValues()[envName]?.trim()
  if (fromEnvFile) return { value: fromEnvFile, source: 'env-file' }
  const fromConfig = stored?.trim()
  if (fromConfig) return { value: fromConfig, source: 'config' }
  return { value: undefined, source: null }
}

/** API Key 优先级：进程环境变量 > .env > config.json */
export function resolveApiKey(): ResolvedValue {
  return pickValue('DEEPSEEK_API_KEY', loadConfig().deepseekApiKey)
}

/** 接口地址优先级：进程环境变量 > .env > config.json */
export function resolveBaseUrl(): ResolvedValue {
  return pickValue('DEEPSEEK_BASE_URL', loadConfig().deepseekBaseUrl)
}
