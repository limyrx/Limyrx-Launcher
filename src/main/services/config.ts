import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../../shared/types'
import { defaultGameDir, defaultMemoryMb, settingsFile } from './paths'

function defaults(): Settings {
  return {
    memoryMb: defaultMemoryMb(),
    javaPath: null,
    gameDir: defaultGameDir(),
    keepLauncherOpen: true,
    jvmArgs: '-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M',
    autoUpdate: true,
    msClientId: ''
  }
}

let cached: Settings | null = null

export function loadSettings(): Settings {
  if (cached) return cached
  const base = defaults()
  try {
    if (fs.existsSync(settingsFile())) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as Partial<Settings>
      cached = sanitize({ ...base, ...parsed })
      return cached
    }
  } catch {
    // Corrupt settings: fall back to defaults rather than blocking startup.
  }
  cached = base
  saveSettings(base)
  return cached
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = sanitize({ ...loadSettings(), ...patch })
  cached = next
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
    fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2), 'utf8')
  } catch (error) {
    console.error('[settings] save failed', error)
  }
  return next
}

function sanitize(settings: Settings): Settings {
  const memoryMb = Number.isFinite(settings.memoryMb) ? settings.memoryMb : defaultMemoryMb()
  return {
    memoryMb: Math.max(1024, Math.min(32768, Math.round(memoryMb))),
    javaPath: settings.javaPath?.trim() ? settings.javaPath.trim() : null,
    gameDir: settings.gameDir?.trim() ? settings.gameDir.trim() : defaultGameDir(),
    keepLauncherOpen: Boolean(settings.keepLauncherOpen),
    jvmArgs: typeof settings.jvmArgs === 'string' ? settings.jvmArgs : defaults().jvmArgs,
    autoUpdate: Boolean(settings.autoUpdate),
    msClientId: typeof settings.msClientId === 'string' ? settings.msClientId.trim() : ''
  }
}
