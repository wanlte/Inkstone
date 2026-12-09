import { statSync } from 'node:fs'
import path from 'node:path'
import type { VaultRecent, VaultSession } from '../../shared/types'
import { readVaultMeta } from '../services/vault-meta-service'
import { loadConfig, saveConfig } from './config'

const MAX_RECENT = 8
const MAX_TABS = 40

function isDirectory(root: string): boolean {
  try {
    return statSync(root).isDirectory()
  } catch {
    return false
  }
}

export function rememberVault(root: string): void {
  const config = loadConfig()
  const recentVaults = [root, ...(config.recentVaults ?? []).filter((item) => item !== root)].slice(
    0,
    MAX_RECENT
  )
  if (config.lastVault === root && config.recentVaults?.[0] === root) return
  saveConfig({ ...config, lastVault: root, recentVaults })
}

export function listRecentVaults(): VaultRecent[] {
  const config = loadConfig()
  const roots = [
    ...new Set([...(config.lastVault ? [config.lastVault] : []), ...(config.recentVaults ?? [])])
  ].slice(0, MAX_RECENT)
  return roots.map((root) => {
    const exists = isDirectory(root)
    if (!exists) {
      return { root, name: path.basename(root) || root, exists }
    }
    const meta = readVaultMeta(root)
    return {
      root,
      name: meta.name,
      exists,
      ...(meta.remark ? { remark: meta.remark } : {}),
      ...(meta.intro ? { intro: meta.intro } : {})
    }
  })
}

export function sanitizeVaultSession(raw: unknown): VaultSession | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const tabs: string[] = []
  if (Array.isArray(value.tabs)) {
    for (const item of value.tabs) {
      if (typeof item !== 'string') continue
      const rel = item.trim()
      if (!rel || rel.length > 500 || rel.includes('\u0000')) continue
      if (tabs.includes(rel)) continue
      tabs.push(rel)
      if (tabs.length >= MAX_TABS) break
    }
  }
  const active =
    typeof value.active === 'string' && tabs.includes(value.active) ? value.active : null
  const scopeDir = typeof value.scopeDir === 'string' ? value.scopeDir.slice(0, 500) : ''
  return { tabs, active, scopeDir }
}

export function readVaultSession(root: string): VaultSession | null {
  return sanitizeVaultSession(loadConfig().vaultSessions?.[root])
}

export function writeVaultSession(root: string, session: VaultSession): void {
  const config = loadConfig()
  const keep = [...new Set([root, ...(config.recentVaults ?? [])])].slice(0, MAX_RECENT)
  const sessions: Record<string, VaultSession> = {}
  for (const key of keep) {
    const value = key === root ? session : sanitizeVaultSession(config.vaultSessions?.[key])
    if (value) sessions[key] = value
  }
  saveConfig({ ...config, vaultSessions: sessions })
}
