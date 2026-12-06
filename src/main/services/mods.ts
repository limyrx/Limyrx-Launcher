import fs from 'node:fs'
import path from 'node:path'
import type { Progress } from '../../shared/types'
import { MC_VERSION } from '../../shared/types'
import { downloadFile, httpJson, USER_AGENT } from './net'

type ModrinthVersion = {
  version_number: string
  files: Array<{ filename: string; url: string; primary: boolean; size: number; hashes?: { sha1?: string; sha512?: string } }>
}

type ModDependency = {
  /** Modrinth project slug. */
  project: string
  /** Human name used in progress messages. */
  label: string
}

const REQUIRED_MODS: ModDependency[] = [
  { project: 'fabric-api', label: 'Fabric API' },
  { project: 'fabric-language-kotlin', label: 'Fabric Language Kotlin' }
]

export async function ensureRequiredMods(
  modsDir: string,
  onProgress: (progress: Progress) => void
): Promise<void> {
  fs.mkdirSync(modsDir, { recursive: true })

  for (const dep of REQUIRED_MODS) {
    const installed = findInstalled(modsDir, dep.project)
    if (installed) continue

    onProgress({
      phase: 'mods',
      message: `Downloading ${dep.label}…`,
      percent: null
    })

    const version = await latestModrinthVersion(dep.project)
    const file = version.files.find((f) => f.primary) ?? version.files[0]
    if (!file) throw new Error(`No download available for ${dep.label}.`)

    const dest = path.join(modsDir, file.filename)
    await downloadFile(file.url, dest, {
      onProgress: (received, total) => {
        onProgress({
          phase: 'mods',
          message: `Downloading ${dep.label}…`,
          percent: total ? received / total : null,
          detail: `${formatMb(received)}${total ? ` / ${formatMb(total)}` : ''}`
        })
      }
    })
    writeIndex(modsDir, dep.project, file.filename)
  }
}

/**
 * Fabric API and FLK ship versioned filenames, so presence is detected by the
 * Modrinth project slug kept in a small sidecar index.
 */
function findInstalled(modsDir: string, project: string): boolean {
  const index = readIndex(modsDir)
  const entry = index[project]
  if (!entry) return false
  return fs.existsSync(path.join(modsDir, entry))
}

function readIndex(modsDir: string): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(path.join(modsDir, '.limyrx-mods.json'), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

function writeIndex(modsDir: string, project: string, filename: string): void {
  const index = readIndex(modsDir)
  index[project] = filename
  fs.writeFileSync(path.join(modsDir, '.limyrx-mods.json'), JSON.stringify(index, null, 2), 'utf8')
}

async function latestModrinthVersion(project: string): Promise<ModrinthVersion> {
  const query = new URLSearchParams({
    game_versions: JSON.stringify([MC_VERSION]),
    loaders: JSON.stringify(['fabric'])
  })
  const versions = await httpJson<ModrinthVersion[]>(
    `https://api.modrinth.com/v2/project/${encodeURIComponent(project)}/version?${query.toString()}`,
    { headers: { 'User-Agent': USER_AGENT } }
  )
  if (!versions.length) {
    throw new Error(`No Fabric ${MC_VERSION} build found for ${project} on Modrinth yet.`)
  }
  return versions[0]
}

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export { writeIndex as recordModInstall }
