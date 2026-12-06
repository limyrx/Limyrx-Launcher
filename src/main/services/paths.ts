import { app } from 'electron'
import os from 'node:os'
import path from 'node:path'

/** Launcher-owned data (settings, account, downloaded runtime). */
export function dataDir(): string {
  return app.getPath('userData')
}

export function settingsFile(): string {
  return path.join(dataDir(), 'settings.json')
}

export function accountFile(): string {
  return path.join(dataDir(), 'account.json')
}

export function runtimeDir(): string {
  return path.join(dataDir(), 'runtime')
}

export function logsDir(): string {
  return path.join(dataDir(), 'logs')
}

/** Default game root, kept separate from .minecraft so we never touch vanilla installs. */
export function defaultGameDir(): string {
  return path.join(os.homedir(), '.limyrx')
}

export function defaultMemoryMb(): number {
  const half = Math.round(os.totalmem() / 1024 / 1024 / 2)
  const rounded = Math.round(half / 512) * 512
  return Math.max(2048, Math.min(8192, rounded))
}
