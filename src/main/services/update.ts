import { createPublicKey, verify } from 'node:crypto'
import type { LauncherUpdate, ModUpdate } from '../../shared/types'
import { LIMYRX_API } from '../../shared/types'
import { httpJson } from './net'

/**
 * Ed25519 key published by the Limyrx backend; the same key the in-game
 * updater verifies manifests with (dev/cloudmc/cosmetic/CapeBackend.java).
 */
const UPDATE_PUBLIC_KEY = 'MCowBQYDK2VwAyEA27MlG2yzKF848rcXScbnoWLqHfj5El8CW9i3r3v3gts='

export type UpdateManifest = {
  version?: string
  fileName?: string
  url?: string
  size?: number
  sha256?: string
  sig?: string
  notes?: string
  mandatory?: boolean
}

type RawUpdate = UpdateManifest

function absoluteUrl(url: string): string {
  return url.startsWith('http') ? url : `${LIMYRX_API}${url}`
}

export async function fetchUpdate(): Promise<ModUpdate | null> {
  try {
    const raw = await httpJson<UpdateManifest>(`${LIMYRX_API}/api/update`)
    if (!raw.version || !raw.fileName || !raw.url) return null

    const update: ModUpdate = {
      version: raw.version,
      fileName: raw.fileName,
      url: absoluteUrl(raw.url),
      size: Number(raw.size ?? 0),
      sha256: raw.sha256 ?? '',
      notes: raw.notes ?? ''
    }

    if (!verifyManifest(raw, update.url)) return null
    return update
  } catch {
    return null
  }
}

/**
 * Launcher self-update feed: served by the Limyrx Launcher Update Service
 * (127.0.0.1:18084 behind Caddy at /api/launcher/update).
 */
export async function fetchLauncherUpdate(platform: string): Promise<LauncherUpdate | null> {
  try {
    const raw = await httpJson<UpdateManifest>(
      `${LIMYRX_API}/api/launcher/update?platform=${encodeURIComponent(platform)}`
    )
    if (!raw.version || !raw.fileName || !raw.url) return null

    const update: LauncherUpdate = {
      version: raw.version,
      fileName: raw.fileName,
      url: absoluteUrl(raw.url),
      size: Number(raw.size ?? 0),
      sha256: raw.sha256 ?? '',
      notes: raw.notes ?? '',
      mandatory: raw.mandatory === true
    }

    if (!verifyManifest(raw, update.url)) return null
    return update
  } catch {
    return null
  }
}

function verifyManifest(raw: UpdateManifest, rawUrl: string): boolean {
  const sig = raw.sig?.trim()
  // Mirrors the in-game updater: older builds publish no signature, so only
  // trust them when they come from the HTTPS update route.
  if (!sig) {
    return rawUrl.startsWith('https://') || rawUrl.startsWith('/updates/')
  }
  if (!raw.sha256) return false

  const message = `${raw.version}|${raw.fileName}|${raw.size}|${raw.sha256}|${rawUrl}`
  try {
    const key = createPublicKey({
      key: Buffer.from(UPDATE_PUBLIC_KEY, 'base64'),
      format: 'der',
      type: 'spki'
    })
    return verify(null, Buffer.from(message, 'utf8'), key, Buffer.from(sig, 'base64'))
  } catch {
    return false
  }
}

/** Reads the installed Limyrx version from the mods folder (limyrx-<version>.jar). */
export function readInstalledLimyrx(modsDir: string, readdir: (dir: string) => string[]): string | null {
  try {
    const jars = readdir(modsDir)
      .map((name) => /^limyrx-(.+)\.jar$/i.exec(name)?.[1])
      .filter((v): v is string => Boolean(v))
    if (!jars.length) return null
    return jars.sort(compareVersions).at(-1) ?? null
  } catch {
    return null
  }
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0)
  const pb = b.split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}
