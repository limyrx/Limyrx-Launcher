/** Shared contracts between the Electron main process, preload and the React UI. */

export type Account = {
  uuid: string
  name: string
  accessToken: string
  refreshToken?: string
  /** Epoch ms when the Minecraft access token expires. */
  expiresAt: number
  skin?: string
  /** True for a local offline (cracked) session with a typed name. */
  offline?: boolean
}

export type Settings = {
  /** Max heap in MiB. */
  memoryMb: number
  /** Custom java executable, null = auto-detect. */
  javaPath: string | null
  /** Root game directory (acts as .minecraft). */
  gameDir: string
  keepLauncherOpen: boolean
  /** Extra JVM args, whitespace separated. */
  jvmArgs: string
  autoUpdate: boolean
  /** Optional custom Microsoft OAuth client id. */
  msClientId: string
}

export type ModUpdate = {
  version: string
  fileName: string
  url: string
  size: number
  sha256: string
  notes: string
}

export type LauncherUpdate = {
  version: string
  fileName: string
  url: string
  size: number
  sha256: string
  notes: string
  /** When true the launcher must install it, with no "Later" option. */
  mandatory: boolean
}

export type InstallResult = {
  ok: boolean
  error?: string
}

export type InstalledInfo = {
  /** Installed Limyrx mod version, if any. */
  limyrxVersion: string | null
  /** Fabric loader version, if installed. */
  fabricVersion: string | null
  /** True when the vanilla 1.21.11 client is installed. */
  vanillaReady: boolean
}

export type Phase =
  | 'idle'
  | 'checking'
  | 'java'
  | 'vanilla'
  | 'fabric'
  | 'mods'
  | 'launching'
  | 'running'
  | 'error'

export type Progress = {
  phase: Phase
  message: string
  /** 0..1, or null for indeterminate. */
  percent: number | null
  detail?: string
}

export type JavaInfo = {
  path: string | null
  major: number | null
  ready: boolean
}

export type LauncherState = {
  account: Account | null
  settings: Settings
  update: ModUpdate | null
  installed: InstalledInfo
  installedLauncherVersion: string | null
  launcherUpdate: LauncherUpdate | null
  java: JavaInfo
  progress: Progress
  /** Latest log lines, oldest first (capped). */
  logs: string[]
  /** Set while the game process is alive. */
  running: boolean
}

export type DeviceCodeInfo = {
  userCode: string
  verificationUri: string
  message: string
  expiresIn: number
}

export type LoginResult =
  | { ok: true; account: Account }
  | { ok: false; error: string }

export type LaunchResult = { ok: true } | { ok: false; error: string }

/** The API exposed on `window.limyrx` by the preload script. */
export type LimyrxApi = {
  getState(): Promise<LauncherState>
  onState(cb: (state: LauncherState) => void): () => void
  onDeviceCode(cb: (info: DeviceCodeInfo) => void): () => void
  onLog(cb: (line: string) => void): () => void

  login(): Promise<LoginResult>
  /** Offline (cracked) session: only a name is needed, no Microsoft account. */
  loginOffline(name: string): Promise<LoginResult>
  logout(): Promise<void>
  cancelLogin(): Promise<void>

  launch(): Promise<LaunchResult>
  cancelLaunch(): Promise<void>

  updateSettings(patch: Partial<Settings>): Promise<Settings>
  refreshUpdate(): Promise<ModUpdate | null>
  refreshLauncherUpdate(): Promise<LauncherUpdate | null>
  installLauncherUpdate(update: LauncherUpdate): Promise<InstallResult>

  pickJava(): Promise<string | null>
  pickGameDir(): Promise<string | null>
  openGameDir(): Promise<void>
  openUrl(url: string): Promise<void>

  openLogs(): Promise<void>
  getSystemInfo(): Promise<{ totalMemoryMb: number; platform: string; arch: string; appVersion: string }>

  windowMinimize(): void
  windowToggleMaximize(): void
  windowClose(): void
}

export const MC_VERSION = '1.21.11'
export const LIMYRX_API = 'https://api.limyrx.online'
export const FABRIC_MIN_LOADER = '0.18.1'
