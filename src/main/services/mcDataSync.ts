import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Account } from '../../shared/types'
import { defaultGameDir } from './paths'

const DATA_FILES = ['options.txt', 'servers.dat'] as const

function resolveDir(dir: string): string {
  const trimmed = dir.trim()
  if (!trimmed) return defaultGameDir()
  if (trimmed === '~') return os.homedir()
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2))
  }
  return path.resolve(trimmed)
}

function normalizeUuid(raw: string | undefined | null): string {
  if (!raw) return ''
  const trimmed = raw.trim().toLowerCase()
  const hex = trimmed.replace(/-/g, '')
  if (/^[0-9a-f]{32}$/.test(hex)) {
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return trimmed
}

function isOfflineUuid(raw: string): boolean {
  const norm = normalizeUuid(raw)
  return /^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(norm)
}

function readAuthClientUuid(lockerBase: string): string {
  try {
    const authPath = path.join(lockerBase, 'auth.json')
    if (!fs.existsSync(authPath)) return ''
    const parsed = JSON.parse(fs.readFileSync(authPath, 'utf8')) as { uuid?: unknown }
    return typeof parsed?.uuid === 'string' ? normalizeUuid(parsed.uuid) : ''
  } catch {
    return ''
  }
}

function findExistingClientFolder(lockerBase: string): string {
  try {
    const accountsDir = path.join(lockerBase, 'accounts')
    if (!fs.existsSync(accountsDir)) return ''
    const entries = fs
      .readdirSync(accountsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    const clientFolders = entries.filter((name) => name !== 'default' && !isOfflineUuid(name))
    if (clientFolders.length === 1) return clientFolders[0]
    if (entries.length === 1) return entries[0]
  } catch {
    // ignore
  }
  return ''
}

/**
 * Resolves the canonical client UUID used for ~/.limyrx/accounts/<uuid>/config/,
 * preferring the authenticated client UUID in auth.json (or existing client folder)
 * over temporary offline MD5 session UUIDs.
 */
export function resolveClientAccountId(account: Account | null): string {
  const lockerBase = defaultGameDir()
  const authUuid = readAuthClientUuid(lockerBase)
  if (authUuid && !isOfflineUuid(authUuid)) return authUuid

  if (account && !account.offline) {
    const sessionUuid = normalizeUuid(account.uuid)
    if (sessionUuid && !isOfflineUuid(sessionUuid)) return sessionUuid
  }

  const existing = findExistingClientFolder(lockerBase)
  if (existing) return existing

  if (authUuid) return authUuid

  const fallback = account ? normalizeUuid(account.uuid) : ''
  return fallback || 'default'
}

function hasContent(file: string): boolean {
  try {
    return fs.statSync(file).size > 0
  } catch {
    return false
  }
}

function filesEqual(a: string, b: string): boolean {
  try {
    const statA = fs.statSync(a)
    const statB = fs.statSync(b)
    if (statA.size !== statB.size) return false
    return Buffer.compare(fs.readFileSync(a), fs.readFileSync(b)) === 0
  } catch {
    return false
  }
}

function copyAtomic(src: string, dst: string): void {
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  const tmp = `${dst}.tmp-${process.pid}`
  try {
    fs.copyFileSync(src, tmp)
    fs.renameSync(tmp, dst)
    try {
      const stat = fs.statSync(src)
      fs.utimesSync(dst, stat.atime, stat.mtime)
    } catch {
      // timestamp preservation is best-effort
    }
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true })
    } catch {
      // ignore
    }
  }
}

/**
 * Reconciles options.txt and servers.dat between the active gameDir and
 * ~/.limyrx/accounts/<client-uuid>/config/ before Minecraft starts.
 */
export function prepareGameDataBeforeLaunch(gameDir: string, account: Account | null): void {
  const liveRoot = resolveDir(gameDir)
  const lockerBase = defaultGameDir()
  const accountId = resolveClientAccountId(account)
  const lockerConfigDir = path.join(lockerBase, 'accounts', accountId, 'config')

  fs.mkdirSync(liveRoot, { recursive: true })
  fs.mkdirSync(lockerConfigDir, { recursive: true })

  for (const fileName of DATA_FILES) {
    try {
      const live = path.join(liveRoot, fileName)
      const locker = path.join(lockerConfigDir, fileName)

      if (!hasContent(live) && !hasContent(locker)) {
        const rootCopy = path.join(lockerBase, fileName)
        if (path.resolve(rootCopy) !== path.resolve(live) && hasContent(rootCopy)) {
          copyAtomic(rootCopy, locker)
        }
      }

      const liveOk = hasContent(live)
      const lockerOk = hasContent(locker)

      if (!liveOk && lockerOk) {
        copyAtomic(locker, live)
      } else if (liveOk && !lockerOk) {
        copyAtomic(live, locker)
      } else if (liveOk && lockerOk && !filesEqual(live, locker)) {
        const liveStat = fs.statSync(live)
        const lockerStat = fs.statSync(locker)
        if (lockerStat.mtimeMs > liveStat.mtimeMs + 1000) {
          copyAtomic(locker, live)
        } else {
          copyAtomic(live, locker)
        }
      }
    } catch {
      // Never block game launch on settings mirror errors.
    }
  }
}

/**
 * Mirrors options.txt and servers.dat from the active gameDir into
 * ~/.limyrx/accounts/<client-uuid>/config/ after Minecraft exits.
 */
export function mirrorGameDataAfterExit(gameDir: string, account: Account | null): void {
  const liveRoot = resolveDir(gameDir)
  const lockerBase = defaultGameDir()
  const accountId = resolveClientAccountId(account)
  const lockerConfigDir = path.join(lockerBase, 'accounts', accountId, 'config')

  for (const fileName of DATA_FILES) {
    try {
      const live = path.join(liveRoot, fileName)
      const locker = path.join(lockerConfigDir, fileName)
      if (!hasContent(live)) continue
      if (hasContent(locker) && filesEqual(live, locker)) continue
      copyAtomic(live, locker)
    } catch {
      // Best-effort sync on exit.
    }
  }
}
