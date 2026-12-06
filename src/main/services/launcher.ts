import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { app } from 'electron'
import type { ChildProcess } from 'node:child_process'
import { createMinecraftProcessWatcher, launch, Version } from '@xmcl/core'
import type {
  Account,
  DeviceCodeInfo,
  InstallResult,
  LaunchResult,
  LauncherState,
  LauncherUpdate,
  LoginResult,
  Progress,
  Settings
} from '../../shared/types'
import {
  clearAccount,
  ensureFresh,
  loadAccount,
  loginOffline,
  loginWithDeviceCode,
  saveAccount
} from './auth'
import { loadSettings, saveSettings } from './config'
import { dataDir, defaultGameDir, defaultMemoryMb, logsDir } from './paths'
import { ensureInstalled, readInstalled } from './install'
import { ensureJava, detectJava } from './java'
import { mirrorGameDataAfterExit, prepareGameDataBeforeLaunch } from './mcDataSync'
import { downloadFile } from './net'
import { fetchLauncherUpdate, fetchUpdate } from './update'

const IDLE: Progress = { phase: 'idle', message: 'Ready when you are', percent: null }

/** Desktop platform key used by the Limyrx launcher update feed. */
function platformKey(): string {
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  if (process.platform === 'win32') return `win-${arch}`
  if (process.platform === 'linux') return `linux-${arch}`
  return `darwin-${arch}`
}

const INSTALLER_PREFIXES = [
  // Portable user install: ~/.local/opt/limyrx-client
  () => path.join(os.homedir(), '.local/opt/limyrx-client'),
  // System install: /usr
  () => '/usr'
]

function findInstallPrefix(): string | null {
  for (const candidate of INSTALLER_PREFIXES) {
    const root = candidate()
    if (fs.existsSync(path.join(root, 'usr/bin/limyrx-client'))) return root
  }
  return null
}

function launcherVersionFile(): string {
  return path.join(dataDir(), 'launcher-version')
}

export function readInstalledLauncherVersion(): string | null {
  try {
    const raw = fs.readFileSync(launcherVersionFile(), 'utf8').trim()
    return raw || null
  } catch {
    return null
  }
}

function writeInstalledLauncherVersion(version: string): void {
  try {
    fs.mkdirSync(path.dirname(launcherVersionFile()), { recursive: true })
    fs.writeFileSync(launcherVersionFile(), version, 'utf8')
  } catch {
    // Version bookkeeping must never block an update.
  }
}

/** Single source of truth for the launcher. The renderer only reads snapshots. */
export class LauncherService extends EventEmitter {
  private state: LauncherState
  private loginAbort: AbortController | null = null
  private launchAbort: AbortController | null = null
  private gameProcess: ChildProcess | null = null
  private activeGameSession: { gameDir: string; account: Account } | null = null

  constructor() {
    super()
    app.on('before-quit', async (event) => {
      if (this.activeGameSession) {
        mirrorGameDataAfterExit(this.activeGameSession.gameDir, this.activeGameSession.account)
      }
      // Windows cannot replace a running executable; swap the queued update
      // right before quitting, then exit so the new build can start.
      const pending = this.pendingLauncherUpdate
      if (!pending) return
      event.preventDefault()
      this.pendingLauncherUpdate = null
      try {
        const exeDir = path.dirname(process.execPath)
        const source = path.join(dataDir(), 'launcher-updates', pending.fileName)
        fs.mkdirSync(exeDir, { recursive: true })
        fs.copyFileSync(source, path.join(exeDir, pending.fileName))
        fs.rmSync(source, { force: true })
        writeInstalledLauncherVersion(pending.version)
      } catch (error) {
        this.log(`Launcher update swap failed: ${errorMessage(error)}`, true)
      }
      app.exit(0)
    })
    const settings = loadSettings()
    this.state = {
      account: loadAccount(),
      settings,
      update: null,
      installed: readInstalled(settings.gameDir),
      installedLauncherVersion: readInstalledLauncherVersion(),
      launcherUpdate: null,
      java: { path: null, major: null, ready: false },
      progress: { ...IDLE },
      logs: [],
      running: false
    }
  }

  async init(): Promise<void> {
    // The setting only controls the startup checks; Play still fetches the feed
    // when needed so a fresh install can bootstrap Limyrx.
    const startupChecks: Array<Promise<void>> = [this.refreshJava()]
    if (this.state.settings.autoUpdate) {
      startupChecks.push(this.refreshUpdate())
      startupChecks.push(this.refreshLauncherUpdate().then(() => undefined))
    }
    await Promise.allSettled(startupChecks)
  }

  getState(): LauncherState {
    return this.snapshot()
  }

  onStateChange(callback: (state: LauncherState) => void): () => void {
    this.on('state', callback)
    return () => this.off('state', callback)
  }

  onDeviceCode(callback: (info: DeviceCodeInfo) => void): () => void {
    this.on('device-code', callback)
    return () => this.off('device-code', callback)
  }

  onLog(callback: (line: string) => void): () => void {
    this.on('log', callback)
    return () => this.off('log', callback)
  }

  async refreshUpdate(): Promise<void> {
    const update = await fetchUpdate()
    this.setState({ update })
  }

  async refreshLauncherUpdate(): Promise<LauncherUpdate | null> {
    const update = await fetchLauncherUpdate(platformKey())
    const installed = readInstalledLauncherVersion()
    this.setState({ launcherUpdate: update, installedLauncherVersion: installed })
    return update
  }

  /**
   * Downloads the latest launcher release, verifies it and swaps the running
   * install for the new build (portable tarball) or queues it for a clean
   * replace (portable exe on Windows). Then relaunches automatically.
   */
  async installLauncherUpdate(update: LauncherUpdate): Promise<InstallResult> {
    const runtimeDir = path.join(dataDir(), 'launcher-updates')
    const dest = path.join(runtimeDir, update.fileName)
    try {
      await downloadFile(update.url, dest, { sha256: update.sha256 })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.log(`Launcher update download failed: ${message}`, true)
      return { ok: false, error: `Launcher update download failed: ${message}` }
    }

    if (update.fileName.endsWith('.tar.gz')) {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'limyrx-launcher-update-'))
      try {
        const proc = spawn('tar', ['-xzf', dest, '-C', tmpRoot], { stdio: 'ignore' })
        const code = await new Promise<number>((resolve, reject) => {
          proc.on('error', reject)
          proc.on('exit', (c) => resolve(c ?? 1))
        })
        if (code !== 0) throw new Error(`tar exited with ${code}`)
        const extractedUsr = path.join(tmpRoot, 'usr')
        const prefix = findInstallPrefix()
        if (!prefix || !fs.existsSync(extractedUsr)) {
          return { ok: false, error: 'Unexpected launcher archive layout.' }
        }
        fs.rmSync(prefix, { recursive: true, force: true })
        fs.renameSync(extractedUsr, prefix)
        writeInstalledLauncherVersion(update.version)
        this.log(`Launcher updated to ${update.version}; relaunching…`)
        this.relaunchDetached()
        return { ok: true }
      } finally {
        try {
          fs.rmSync(tmpRoot, { recursive: true, force: true })
        } catch {
          // best effort cleanup
        }
      }
    }

    // Non-tarball artifacts (portable exe): Windows cannot replace a running
    // executable, so queue the file and swap it right after the quit.
    this.pendingLauncherUpdate = update
    this.log(`Launcher update ${update.version} downloaded; restarting to replace the binary…`)
    app.quit()
    return { ok: true }
  }

  private pendingLauncherUpdate: LauncherUpdate | null = null

  private relaunchDetached(): void {
    try {
      const child = spawn(process.execPath, [], { detached: true, stdio: 'ignore' })
      child.unref()
    } catch {
      // Relaunch is best-effort; the user can start the launcher again.
    }
    setTimeout(() => {
      try {
        app.exit(0)
      } catch {
        // ignore
      }
    }, 3000)
  }

  async refreshJava(): Promise<void> {
    const java = await detectJava(this.state.settings)
    this.setState({ java })
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const settings = saveSettings(patch)
    this.setState({
      settings,
      installed: readInstalled(settings.gameDir)
    })
    await this.refreshJava()
    return settings
  }

  async login(): Promise<LoginResult> {
    this.loginAbort?.abort()
    const controller = new AbortController()
    this.loginAbort = controller

    try {
      const account = await loginWithDeviceCode(
        this.state.settings.msClientId,
        (info) => this.emit('device-code', info),
        controller.signal
      )
      saveAccount(account)
      this.setState({ account })
      this.log(`Signed in as ${account.name}.`)
      return { ok: true, account }
    } catch (error) {
      if (isAbort(error)) return { ok: false, error: 'Microsoft sign-in was cancelled.' }
      return { ok: false, error: errorMessage(error) }
    } finally {
      if (this.loginAbort === controller) this.loginAbort = null
    }
  }

  async loginOffline(name: string): Promise<LoginResult> {
    try {
      const account = loginOffline(name)
      saveAccount(account)
      this.setState({ account })
      this.log(`Playing offline as ${account.name}.`)
      return { ok: true, account }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }

  async cancelLogin(): Promise<void> {
    this.loginAbort?.abort()
    this.loginAbort = null
  }

  async logout(): Promise<void> {
    clearAccount()
    this.setState({ account: null })
    this.log('Signed out.')
  }

  async launch(): Promise<LaunchResult> {
    if (this.state.running) return { ok: false, error: 'Minecraft is already running.' }
    if (!this.state.account) return { ok: false, error: 'Sign in or enter a name before launching.' }

    this.launchAbort?.abort()
    const controller = new AbortController()
    this.launchAbort = controller

    try {
      let account: Account = this.state.account
      if (!account.offline) {
        // Offline sessions have no refresh token and never expire.
        account = await ensureFresh(account, this.state.settings.msClientId)
        saveAccount(account)
        this.setState({ account })
      }

      const update = this.state.update ?? (await fetchUpdate())
      this.setState({ update })

      const result = await ensureInstalled(
        this.state.settings.gameDir,
        update,
        (progress) => this.setProgress(progress),
        controller.signal
      )
      this.setState({ installed: result.installed })

      this.setProgress({
        phase: 'launching',
        message: 'Starting Minecraft…',
        percent: null,
        detail: `Fabric ${result.installed.fabricVersion ?? 'loader'}`
      })

      const version = await Version.parse(this.state.settings.gameDir, result.versionId)
      const java = await ensureJava(this.state.settings, version, (progress) => this.setProgress(progress))
      this.setState({ java })

      if (!java.path || !java.ready) {
        throw new Error('Java 21 or newer is required to launch Minecraft 1.21.11.')
      }

      const settings = this.state.settings
      const extraJVMArgs = settings.jvmArgs.trim() ? settings.jvmArgs.trim().split(/\s+/) : undefined

      prepareGameDataBeforeLaunch(settings.gameDir, account)

      const child = await launch({
        gamePath: settings.gameDir,
        resourcePath: settings.gameDir,
        javaPath: java.path,
        version,
        gameProfile: { name: account.name, id: account.uuid },
        accessToken: account.accessToken,
        // Offline/cracked sessions use the legacy "mojang" user type; the
        // Microsoft flow uses "msa" (both are passed through to the game).
        userType: (account.offline ? 'mojang' : 'msa') as 'mojang',
        launcherName: 'Limyrx Launcher',
        launcherBrand: 'limyrx-launcher',
        minMemory: settings.memoryMb,
        maxMemory: settings.memoryMb,
        extraJVMArgs,
        nativeRoot: path.join(settings.gameDir, 'versions', result.versionId, `${result.versionId}-natives`)
      })

      this.gameProcess = child
      this.activeGameSession = { gameDir: settings.gameDir, account }
      this.watchProcess(child)
      this.setProgress({
        phase: 'launching',
        message: 'Minecraft is starting…',
        percent: null,
        detail: 'The game window will appear shortly'
      })
      this.log(`Launched Minecraft ${result.versionId} with Java ${java.major}.`)
      return { ok: true }
    } catch (error) {
      if (isAbort(error)) {
        this.setProgress({ ...IDLE, message: 'Launch cancelled' })
        return { ok: false, error: 'Launch was cancelled.' }
      }
      this.setProgress({
        phase: 'error',
        message: 'Could not launch Minecraft',
        percent: null,
        detail: errorMessage(error)
      })
      this.log(`Launch failed: ${errorMessage(error)}`, true)
      return { ok: false, error: errorMessage(error) }
    } finally {
      if (this.launchAbort === controller) this.launchAbort = null
    }
  }

  async cancelLaunch(): Promise<void> {
    this.launchAbort?.abort()
    this.launchAbort = null
  }

  openLogsPath(): string {
    fs.mkdirSync(logsDir(), { recursive: true })
    const file = path.join(logsDir(), 'launcher.log')
    if (!fs.existsSync(file)) fs.writeFileSync(file, '', 'utf8')
    return file
  }

  private watchProcess(child: ChildProcess): void {
    const watcher = createMinecraftProcessWatcher(child)

    watcher.on('minecraft-window-ready', () => {
      this.setState({
        running: true,
        progress: { phase: 'running', message: 'Limyrx is running', percent: 1 }
      })
      this.emit('game-window-ready')
      this.log('Minecraft window is ready.')
    })

    watcher.on('minecraft-exit', (event) => {
      if (this.activeGameSession) {
        mirrorGameDataAfterExit(this.activeGameSession.gameDir, this.activeGameSession.account)
        this.activeGameSession = null
      }
      this.setState({
        running: false,
        progress: {
          ...IDLE,
          message: event.code === 0 ? 'Game closed' : `Game exited with code ${event.code}`
        }
      })
      this.gameProcess = null
      this.emit('game-exit', event)
      if (event.crashReport) this.log(event.crashReport, true)
      else this.log(`Minecraft exited (code ${event.code}).`)
    })

    watcher.on('error', (error) => {
      if (this.activeGameSession) {
        mirrorGameDataAfterExit(this.activeGameSession.gameDir, this.activeGameSession.account)
        this.activeGameSession = null
      }
      this.setState({
        running: false,
        progress: { phase: 'error', message: 'Minecraft failed to start', percent: null, detail: errorMessage(error) }
      })
      this.gameProcess = null
      this.log(`Minecraft process error: ${errorMessage(error)}`, true)
    })

    child.stdout?.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split(/\r?\n/)) {
        if (line.trim()) this.log(line, /error|exception|fatal/i.test(line))
      }
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split(/\r?\n/)) {
        if (line.trim()) this.log(line, true)
      }
    })
  }

  private setProgress(progress: Progress): void {
    this.setState({ progress })
  }

  private setState(patch: Partial<LauncherState>): void {
    this.state = { ...this.state, ...patch }
    this.emit('state', this.snapshot())
  }

  private snapshot(): LauncherState {
    return JSON.parse(JSON.stringify(this.state)) as LauncherState
  }

  private log(line: string, isError = false): void {
    const text = isError ? `! ${line}` : line
    const logs = [...this.state.logs, text].slice(-250)
    this.state = { ...this.state, logs }
    this.emit('log', text)
    this.emit('state', this.snapshot())

    try {
      fs.mkdirSync(logsDir(), { recursive: true })
      fs.appendFileSync(path.join(logsDir(), 'launcher.log'), `${new Date().toISOString()} ${text}\n`, 'utf8')
    } catch {
      // Logging must never block the launcher.
    }
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function errorMessage(error: unknown): string {
  if (error instanceof AggregateError) {
    // Minecraft asset/library downloads report failures as an AggregateError
    // whose own message is empty — the useful text lives in `errors`.
    const parts = error.errors.map((cause) => errorMessage(cause)).filter(Boolean)
    const unique = [...new Set(parts)]
    if (unique.length) {
      return `${unique.slice(0, 3).join('; ')}${unique.length > 3 ? ` (and ${unique.length - 3} more)` : ''}`
    }
    return 'Several downloads failed (no details reported).'
  }
  if (error instanceof Error) return error.message || error.name || 'Unknown error'
  if (typeof error === 'string') return error || 'Unknown error'
  try {
    const text = JSON.stringify(error)
    return text && text !== '{}' ? text : 'Unknown error'
  } catch {
    return 'Unknown error'
  }
}

export const launcher = new LauncherService()
