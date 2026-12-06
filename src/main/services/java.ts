import fs from 'node:fs'
import path from 'node:path'
import {
  fetchJavaRuntimeManifest,
  installJavaRuntimeTask,
  resolveJava
} from '@xmcl/installer'
import type { ResolvedVersion } from '@xmcl/core'
import type { JavaInfo, Progress, Settings } from '../../shared/types'
import { runtimeDir } from './paths'

const MIN_JAVA = 21

/** Finds a usable Java (>= 21), preferring the user's override. */
export async function detectJava(settings: Settings): Promise<JavaInfo> {
  const candidates = [
    settings.javaPath,
    process.env.JAVA_HOME
      ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
      : null,
    ...defaultCandidates(),
    'java'
  ].filter((value): value is string => Boolean(value?.trim()))

  const checked = new Set<string>()
  let closest: JavaInfo | null = null

  for (const candidate of candidates) {
    const executable = candidate.trim()
    if (checked.has(executable)) continue
    checked.add(executable)

    if (executable !== 'java' && !fs.existsSync(executable)) continue

    const info = await resolveJava(executable).catch(() => undefined)
    if (!info) continue

    const current: JavaInfo = {
      path: info.path,
      major: info.majorVersion,
      ready: info.majorVersion >= MIN_JAVA
    }
    if (!closest || (current.major ?? -1) > (closest.major ?? -1)) closest = current
    if (current.ready) return current
  }

  return closest ?? { path: null, major: null, ready: false }
}

/**
 * Returns a ready Java, installing Mojang's matching runtime when the machine
 * does not already provide Java 21+.
 */
export async function ensureJava(
  settings: Settings,
  version: ResolvedVersion,
  onProgress: (progress: Progress) => void
): Promise<JavaInfo> {
  const detected = await detectJava(settings)
  if (detected.ready) return detected

  onProgress({ phase: 'java', message: 'Installing Java runtime…', percent: null })
  const manifest = await fetchJavaRuntimeManifest({
    target: version.javaVersion?.component || 'java-runtime-gamma'
  })
  await installJavaRuntimeTask({
    destination: runtimeDir(),
    manifest,
    lzma: false
  }).startAndWait({
    onUpdate(task) {
      if (task.total > 0) {
        onProgress({
          phase: 'java',
          message: 'Installing Java runtime…',
          percent: Math.min(1, task.progress / task.total),
          detail: `${formatMb(task.progress)} / ${formatMb(task.total)}`
        })
      }
    }
  })

  const executable = findJavaExecutable(runtimeDir())
  if (!executable) throw new Error('The Java runtime was installed but no java executable was found.')

  const info = await resolveJava(executable).catch(() => undefined)
  if (!info) {
    return { path: executable, major: version.javaVersion?.majorVersion ?? MIN_JAVA, ready: true }
  }
  return { path: info.path, major: info.majorVersion, ready: info.majorVersion >= MIN_JAVA }
}

function defaultCandidates(): string[] {
  if (process.platform === 'win32') {
    const roots = [
      process.env['ProgramFiles'],
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA
    ].filter((value): value is string => Boolean(value))
    const found: string[] = []
    for (const root of roots) {
      found.push(path.join(root, 'Java', 'jdk-21', 'bin', 'java.exe'))
      found.push(path.join(root, 'Microsoft', 'jdk-21', 'bin', 'java.exe'))
      found.push(path.join(root, 'Eclipse Adoptium', 'jdk-21', 'bin', 'java.exe'))
    }
    return found
  }
  if (process.platform === 'darwin') {
    return ['/usr/bin/java', '/opt/homebrew/bin/java', '/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home/bin/java']
  }
  return [
    '/usr/bin/java',
    '/usr/lib/jvm/java-21-openjdk/bin/java',
    '/usr/lib/jvm/java-21-openjdk-amd64/bin/java',
    '/opt/java/openjdk/bin/java'
  ]
}

function findJavaExecutable(root: string): string | null {
  if (!fs.existsSync(root)) return null
  const wanted = process.platform === 'win32' ? 'java.exe' : 'java'

  const walk = (dir: string, depth: number): string | null => {
    if (depth > 6) return null
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return null
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isFile() && entry.name === wanted) return full
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const found = walk(path.join(dir, entry.name), depth + 1)
      if (found) return found
    }
    return null
  }

  return walk(root, 0)
}

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
