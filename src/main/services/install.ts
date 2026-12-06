import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { MinecraftFolder, Version } from '@xmcl/core'
import {
  getLoaderArtifactListFor,
  getVersionList,
  installDependenciesTask,
  installFabricByLoaderArtifact,
  installTask,
  type FabricLoaderArtifact
} from '@xmcl/installer'
import { getDefaultAgent } from '@xmcl/file-transfer'
import type { Task } from '@xmcl/task'
import type { InstalledInfo, ModUpdate, Phase, Progress } from '../../shared/types'
import { FABRIC_MIN_LOADER, MC_VERSION } from '../../shared/types'
import { ensureRequiredMods, recordModInstall } from './mods'
import { delay, downloadFile } from './net'
import { compareVersions, readInstalledLimyrx } from './update'

export type InstallResult = {
  /** The Fabric version id to pass to @xmcl/core launch(). */
  versionId: string
  installed: InstalledInfo
}

/**
 * One shared download agent for the whole install. xmcl otherwise builds a new
 * 16-connection agent per file; with thousands of Minecraft assets that opens
 * thousands of sockets at once and the CDN starts timing out.
 */
const downloadAgent = getDefaultAgent()

export function readInstalled(gameDir: string): InstalledInfo {
  const folder = MinecraftFolder.from(gameDir)
  const modsDir = path.join(gameDir, 'mods')
  const fabricVersionId = findFabricVersionId(gameDir)

  return {
    limyrxVersion: readInstalledLimyrx(modsDir, (dir) => fs.readdirSync(dir)),
    fabricVersion: fabricVersionId ? fabricVersionFromId(fabricVersionId) : null,
    vanillaReady: isVanillaReady(folder)
  }
}

/**
 * A partially downloaded client jar still "exists", but the game refuses to
 * start with it. Verify the checksum so a truncated install is repaired.
 */
function isVanillaReady(folder: MinecraftFolder): boolean {
  const json = folder.getVersionJson(MC_VERSION)
  const jar = folder.getVersionJar(MC_VERSION)
  if (!fs.existsSync(json) || !fs.existsSync(jar)) return false
  try {
    const meta = JSON.parse(fs.readFileSync(json, 'utf8')) as {
      downloads?: { client?: { sha1?: string } }
    }
    const expected = meta.downloads?.client?.sha1
    if (!expected) return true
    const actual = createHash('sha1').update(fs.readFileSync(jar)).digest('hex')
    return actual === expected
  } catch {
    return false
  }
}

/** Installs everything the game needs, returning the Fabric version id to launch. */
export async function ensureInstalled(
  gameDir: string,
  update: ModUpdate | null,
  onProgress: (progress: Progress) => void,
  signal: AbortSignal
): Promise<InstallResult> {
  const installed = readInstalled(gameDir)
  const modsDir = path.join(gameDir, 'mods')
  fs.mkdirSync(modsDir, { recursive: true })

  if (!installed.vanillaReady) {
    // xmcl skips files that already exist, so drop a corrupt jar first.
    fs.rmSync(MinecraftFolder.from(gameDir).getVersionJar(MC_VERSION), { force: true })
    onProgress({ phase: 'vanilla', message: 'Installing Minecraft 1.21.11…', percent: null })
    const list = await getVersionList()
    const meta = list.versions.find((entry) => entry.id === MC_VERSION)
    if (!meta) throw new Error('Minecraft 1.21.11 is not published in the Mojang version manifest yet.')
    await runTrackedRetrying(
      () => installTask(meta, gameDir, { dispatcher: downloadAgent }),
      'vanilla',
      'Installing Minecraft 1.21.11…',
      onProgress,
      signal
    )
  }

  let fabricVersionId = findFabricVersionId(gameDir)
  const fabricVersion = fabricVersionId ? fabricVersionFromId(fabricVersionId) : null
  if (!fabricVersionId || !fabricVersion || compareVersions(fabricVersion, FABRIC_MIN_LOADER) < 0) {
    throwIfAborted(signal)
    onProgress({ phase: 'fabric', message: 'Installing Fabric Loader…', percent: null })
    const artifacts = await getLoaderArtifactListFor(MC_VERSION)
    const loader = selectLoader(artifacts)
    fabricVersionId = await installFabricByLoaderArtifact(loader, gameDir)
  }

  // installFabricByLoaderArtifact only writes the version JSON; its loader and
  // intermediary libraries still need to be downloaded and natives extracted.
  throwIfAborted(signal)
  const resolvedFabric = await Version.parse(gameDir, fabricVersionId!)
  await runTrackedRetrying(
    () => installDependenciesTask(resolvedFabric, { dispatcher: downloadAgent }),
    'fabric',
    'Installing Fabric libraries…',
    onProgress,
    signal
  )

  throwIfAborted(signal)
  await ensureRequiredMods(modsDir, onProgress)

  throwIfAborted(signal)
  if (update) {
    await installLimyrx(update, modsDir, onProgress, signal)
  } else if (!readInstalledLimyrx(modsDir, (dir) => fs.readdirSync(dir))) {
    throw new Error('The Limyrx update feed is unavailable and no Limyrx mod is installed.')
  }

  return { versionId: fabricVersionId!, installed: readInstalled(gameDir) }
}

function selectLoader(artifacts: FabricLoaderArtifact[]): FabricLoaderArtifact {
  if (!artifacts.length) throw new Error('Fabric does not publish a loader for Minecraft 1.21.11 yet.')
  const eligible = artifacts.filter(
    (artifact) =>
      artifact.loader.stable && compareVersions(artifact.loader.version, FABRIC_MIN_LOADER) >= 0
  )
  const pool = eligible.length ? eligible : artifacts
  return [...pool].sort((a, b) => compareVersions(b.loader.version, a.loader.version))[0]
}

async function installLimyrx(
  update: ModUpdate,
  modsDir: string,
  onProgress: (progress: Progress) => void,
  signal: AbortSignal
): Promise<void> {
  const current = readInstalledLimyrx(modsDir, (dir) => fs.readdirSync(dir))
  const dest = path.join(modsDir, update.fileName)
  if (current && compareVersions(current, update.version) >= 0 && fs.existsSync(dest)) return

  onProgress({ phase: 'mods', message: `Downloading Limyrx ${update.version}…`, percent: null })
  await downloadFile(update.url, dest, {
    sha256: update.sha256 || undefined,
    signal,
    onProgress: (received, total) => {
      onProgress({
        phase: 'mods',
        message: `Downloading Limyrx ${update.version}…`,
        percent: total ? received / total : null,
        detail: `${formatMb(received)}${total ? ` / ${formatMb(total)}` : ''}`
      })
    }
  })
  recordModInstall(modsDir, 'limyrx', update.fileName)

  for (const name of fs.readdirSync(modsDir)) {
    if (/^limyrx-.*\.jar$/i.test(name) && name !== update.fileName) {
      fs.rmSync(path.join(modsDir, name), { force: true })
    }
  }
}

/**
 * Mojang's asset CDN drops some connections under load. A fresh pass only
 * downloads what is still missing, so a few retries make installs converge.
 */
async function runTrackedRetrying(
  makeTask: () => Task<any>,
  phase: Phase,
  message: string,
  onProgress: (progress: Progress) => void,
  signal: AbortSignal
): Promise<void> {
  const maxAttempts = 4
  for (let attempt = 1; ; attempt++) {
    throwIfAborted(signal)
    try {
      await runTracked(makeTask(), phase, message, onProgress, signal)
      return
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryableDownloadError(error)) throw error
      onProgress({
        phase,
        message: `Retrying downloads (${attempt}/${maxAttempts - 1})…`,
        percent: null,
        detail: retryDetail(error)
      })
      await delay(2000 * attempt, signal)
    }
  }
}

function isRetryableDownloadError(error: unknown): boolean {
  // The asset installer reports partial failures as an AggregateError with no
  // message of its own; its causes are connection/checksum failures.
  if (error instanceof AggregateError) return true
  const code = (error as { code?: string } | null)?.code ?? ''
  return /^(ETIMEDOUT|ENETUNREACH|ECONNRESET|EPIPE|UND_ERR_)/.test(code)
}

function retryDetail(error: unknown): string {
  if (error instanceof AggregateError) {
    const first = error.errors.find((cause) => (cause as Error)?.message)
    return first instanceof Error ? first.message : 'Several downloads timed out.'
  }
  return error instanceof Error ? error.message : String(error)
}

async function runTracked(
  task: Task<any>,
  phase: Phase,
  message: string,
  onProgress: (progress: Progress) => void,
  signal: AbortSignal
): Promise<void> {
  throwIfAborted(signal)
  let active: Task<any> = task
  const abort = () => void active.cancel().catch(() => undefined)
  signal.addEventListener('abort', abort, { once: true })

  try {
    await task.startAndWait({
      onStart(started) {
        active = started
      },
      onUpdate(updated) {
        if (updated.total > 0) {
          onProgress({
            phase,
            message,
            percent: Math.min(1, updated.progress / updated.total),
            detail: `${formatMb(updated.progress)} / ${formatMb(updated.total)}`
          })
        } else {
          onProgress({ phase, message, percent: null })
        }
      },
      onSucceed() {
        onProgress({ phase, message: `${message} done`, percent: 1 })
      }
    })
  } finally {
    signal.removeEventListener('abort', abort)
  }
  throwIfAborted(signal)
}

function findFabricVersionId(gameDir: string): string | null {
  try {
    return fs
      .readdirSync(path.join(gameDir, 'versions'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /fabric/i.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => compareVersions(fabricVersionFromId(b), fabricVersionFromId(a)))[0] ?? null
  } catch {
    return null
  }
}

function fabricVersionFromId(id: string): string {
  return /fabric(?:-loader)?-?(\d+(?:\.\d+)*)/i.exec(id)?.[1] ?? '0.0.0'
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
}

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
