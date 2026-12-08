import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseEnvFile } from '../src/main/lib/env-file'

const state = vi.hoisted(() => ({ userData: '' }))

vi.mock('electron', () => ({
  app: { getPath: (): string => state.userData }
}))

import {
  configPath,
  ensureConfigFile,
  envFilePaths,
  loadConfig,
  resolveApiKey,
  resolveBaseUrl,
  saveConfig
} from '../src/main/lib/config'

let workDir = ''

function writeEnv(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, content, 'utf8')
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(tmpdir(), 'lkb-config-'))
  state.userData = path.join(workDir, 'userData')
  mkdirSync(state.userData, { recursive: true })
  vi.spyOn(process, 'cwd').mockReturnValue(workDir)
  delete process.env['DEEPSEEK_API_KEY']
  delete process.env['DEEPSEEK_BASE_URL']
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(workDir, { recursive: true, force: true })
  delete process.env['DEEPSEEK_API_KEY']
  delete process.env['DEEPSEEK_BASE_URL']
})

describe('parseEnvFile', () => {
  it('忽略注释与空行，支持 export、引号与行尾注释', () => {
    const parsed = parseEnvFile(
      [
        '# 注释行',
        '',
        'DEEPSEEK_API_KEY=sk-abc',
        'export DEEPSEEK_BASE_URL="https://example.com"  # 行尾注释',
        "QUOTED='  spaced  '",
        'EMPTY=',
        'INVALID_LINE'
      ].join('\n')
    )

    expect(parsed).toEqual({
      DEEPSEEK_API_KEY: 'sk-abc',
      DEEPSEEK_BASE_URL: 'https://example.com',
      QUOTED: '  spaced  ',
      EMPTY: ''
    })
  })

  it('相同键后出现的值覆盖先出现的值', () => {
    expect(parseEnvFile('A=1\nA=2\n')).toEqual({ A: '2' })
  })
})

describe('配置文件', () => {
  it('ensureConfigFile 首次生成模板，已存在时不覆盖', () => {
    const file = ensureConfigFile()
    expect(file).toBe(configPath())
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      deepseekApiKey: '',
      deepseekBaseUrl: ''
    })

    saveConfig({ lastVault: 'D:/notes' })
    ensureConfigFile()
    expect(loadConfig()).toEqual({ lastVault: 'D:/notes' })
  })

  it('.env 查找顺序为工作目录优先，其次用户数据目录', () => {
    expect(envFilePaths()).toEqual([
      path.join(workDir, '.env'),
      path.join(state.userData, '.env')
    ])
  })
})

describe('resolveApiKey 优先级', () => {
  it('没有任何来源时返回空值', () => {
    expect(resolveApiKey()).toEqual({ value: undefined, source: null })
  })

  it('仅 config.json 有值时来源为 config', () => {
    saveConfig({ deepseekApiKey: 'sk-config' })
    expect(resolveApiKey()).toEqual({ value: 'sk-config', source: 'config' })
  })

  it('.env 覆盖 config.json', () => {
    saveConfig({ deepseekApiKey: 'sk-config' })
    writeEnv(path.join(state.userData, '.env'), 'DEEPSEEK_API_KEY=sk-userdata\n')
    expect(resolveApiKey()).toEqual({ value: 'sk-userdata', source: 'env-file' })
  })

  it('工作目录 .env 覆盖用户数据目录 .env', () => {
    writeEnv(path.join(state.userData, '.env'), 'DEEPSEEK_API_KEY=sk-userdata\n')
    writeEnv(path.join(workDir, '.env'), 'DEEPSEEK_API_KEY=sk-workdir\n')
    expect(resolveApiKey()).toEqual({ value: 'sk-workdir', source: 'env-file' })
  })

  it('进程环境变量优先级最高，空白值视为未配置', () => {
    saveConfig({ deepseekApiKey: 'sk-config' })
    writeEnv(path.join(workDir, '.env'), 'DEEPSEEK_API_KEY=sk-workdir\n')
    process.env['DEEPSEEK_API_KEY'] = 'sk-process'
    expect(resolveApiKey()).toEqual({ value: 'sk-process', source: 'process' })

    process.env['DEEPSEEK_API_KEY'] = '   '
    expect(resolveApiKey()).toEqual({ value: 'sk-workdir', source: 'env-file' })
  })
})

describe('resolveBaseUrl', () => {
  it('config.json 与 .env 均可提供接口地址', () => {
    saveConfig({ deepseekBaseUrl: 'https://config.example.com' })
    expect(resolveBaseUrl()).toEqual({
      value: 'https://config.example.com',
      source: 'config'
    })

    writeEnv(path.join(workDir, '.env'), 'DEEPSEEK_BASE_URL=https://env.example.com\n')
    expect(resolveBaseUrl()).toEqual({
      value: 'https://env.example.com',
      source: 'env-file'
    })
  })
})
