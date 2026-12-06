import type {
  Account,
  DeviceCodeInfo,
  InstallResult,
  LauncherState,
  LauncherUpdate,
  LimyrxApi,
  ModUpdate,
  Phase,
  Settings
} from '../../../shared/types'

const inElectron = typeof window !== 'undefined' && 'limyrx' in window && Boolean(window.limyrx)

const DEFAULT_SETTINGS: Settings = {
  memoryMb: 4096,
  javaPath: null,
  gameDir: '~/.limyrx',
  keepLauncherOpen: true,
  jvmArgs:
    '-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M',
  autoUpdate: true,
  msClientId: ''
}

const UPDATE: ModUpdate = {
  version: '1.0.253',
  fileName: 'limyrx-1.0.253.jar',
  url: '',
  size: 36_351_834,
  sha256: '',
  notes:
    'Motion Blur now uses the same velocity-based temporal shader pipeline as MotionBlur Plus, with reprojection, depth-aware sampling and the existing Amount slider.\nFreelook back view, camera transition and smoother camera movement are unchanged.'
}

const LAUNCHER_UPDATE: LauncherUpdate = {
  version: '6.0.146',
  fileName: 'limyrx-client-6.0.146-linux-amd64.tar.gz',
  url: '',
  size: 121_650_117,
  sha256: '',
  notes:
    'Limyrx Client 6.0.146\n- Auto-updater: the launcher now checks the Limyrx update service on startup and can install new Limyrx Client builds automatically.\n- Changelogs: the Changelogs tab now separates the client changelog from the launcher changelog.\n- Home: hero banner slideshow crossfades every 15 seconds between the Newb X Mashi shader screenshots.',
  mandatory: true
}

const MOCK_ACCOUNT: Account = {
  uuid: '00000000-0000-0000-0000-000000000000',
  name: 'PreviewPlayer',
  accessToken: 'preview-token',
  expiresAt: Date.now() + 86_400_000
}

function initialState(): LauncherState {
  return {
    account: null,
    settings: { ...DEFAULT_SETTINGS },
    update: { ...UPDATE },
    installed: { limyrxVersion: '1.0.253', fabricVersion: '0.20.1', vanillaReady: true },
    installedLauncherVersion: '6.0.146',
    launcherUpdate: { ...LAUNCHER_UPDATE },
    java: { path: '/usr/bin/java', major: 21, ready: true },
    progress: { phase: 'idle', message: 'Ready when you are', percent: null },
    logs: [],
    running: false
  }
}

/** Real Electron bridge in the app, a self-contained preview in a plain browser. */
export const api: LimyrxApi = inElectron ? window.limyrx : createPreviewApi()

function createPreviewApi(): LimyrxApi {
  let state = initialState()
  let loginCancelled = false
  let launchCancelled = false
  const stateListeners = new Set<(state: LauncherState) => void>()
  const codeListeners = new Set<(info: DeviceCodeInfo) => void>()
  const logListeners = new Set<(line: string) => void>()

  const patch = (change: Partial<LauncherState>) => {
    state = { ...state, ...change }
    stateListeners.forEach((listener) => listener(state))
  }
  const addLog = (line: string) => {
    state = { ...state, logs: [...state.logs, line].slice(-250) }
    logListeners.forEach((listener) => listener(line))
    stateListeners.forEach((listener) => listener(state))
  }
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

  return {
    getState: async () => state,

    onState(cb) {
      stateListeners.add(cb)
      return () => stateListeners.delete(cb)
    },
    onDeviceCode(cb) {
      codeListeners.add(cb)
      return () => codeListeners.delete(cb)
    },
    onLog(cb) {
      logListeners.add(cb)
      return () => logListeners.delete(cb)
    },

    async login() {
      loginCancelled = false
      const info: DeviceCodeInfo = {
        userCode: 'ABCD-1234',
        verificationUri: 'https://microsoft.com/devicelogin',
        message: 'Enter this code at microsoft.com/devicelogin',
        expiresIn: 900
      }
      codeListeners.forEach((listener) => listener(info))
      addLog('Waiting for Microsoft device-code sign-in…')
      for (let i = 0; i < 12 && !loginCancelled; i++) await sleep(150)
      if (loginCancelled) return { ok: false, error: 'Sign-in was cancelled.' }
      patch({ account: { ...MOCK_ACCOUNT, expiresAt: Date.now() + 86_400_000 } })
      addLog(`Signed in as ${MOCK_ACCOUNT.name}.`)
      return { ok: true, account: { ...MOCK_ACCOUNT } }
    },

    async loginOffline(name) {
      const clean = typeof name === 'string' ? name.trim() : ''
      if (!clean) return { ok: false, error: 'Enter a name to play offline.' }
      if (clean.length > 16) return { ok: false, error: 'Your name must be 16 characters or fewer.' }
      const account: Account = {
        uuid: crypto.randomUUID(),
        name: clean,
        accessToken: 'offline-preview-token',
        expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 365 * 100,
        offline: true
      }
      patch({ account })
      addLog(`Playing offline as ${clean}.`)
      return { ok: true, account }
    },

    async logout() {
      patch({ account: null })
      addLog('Signed out.')
    },

    async cancelLogin() {
      loginCancelled = true
    },

    async launch() {
      if (!state.account) return { ok: false, error: 'Sign in or enter a name before launching.' }
      launchCancelled = false
      const steps: Array<{ phase: Phase; message: string; percent: number | null }> = [
        { phase: 'checking', message: 'Checking installation…', percent: null },
        { phase: 'java', message: 'Checking Java runtime…', percent: 0.35 },
        { phase: 'vanilla', message: 'Installing Minecraft 1.21.11…', percent: 0.6 },
        { phase: 'fabric', message: 'Installing Fabric Loader…', percent: 0.78 },
        { phase: 'mods', message: 'Downloading Limyrx 1.0.253…', percent: 0.92 },
        { phase: 'launching', message: 'Starting Minecraft…', percent: null }
      ]
      for (const step of steps) {
        if (launchCancelled) break
        patch({ progress: { ...step, detail: step.percent ? 'Preview' : undefined } })
        addLog(step.message)
        await sleep(320)
      }
      if (launchCancelled) {
        patch({ progress: { phase: 'idle', message: 'Launch cancelled', percent: null } })
        return { ok: false, error: 'Launch was cancelled.' }
      }
      patch({ running: true, progress: { phase: 'running', message: 'Limyrx is running', percent: 1 } })
      addLog('Minecraft window is ready.')
      await sleep(1400)
      patch({ running: false, progress: { phase: 'idle', message: 'Game closed', percent: null } })
      return { ok: true }
    },

    async cancelLaunch() {
      launchCancelled = true
    },

    async updateSettings(patchSettings) {
      const settings = { ...state.settings, ...patchSettings }
      patch({ settings })
      return settings
    },

    async refreshUpdate() {
      patch({ update: { ...UPDATE } })
      return state.update
    },

    async refreshLauncherUpdate() {
      patch({ launcherUpdate: { ...LAUNCHER_UPDATE } })
      return state.launcherUpdate
    },

    async installLauncherUpdate(update: LauncherUpdate) {
      if (update.version !== LAUNCHER_UPDATE.version) {
        patch({ launcherUpdate: { ...update } })
      }
      return { ok: true } as InstallResult
    },

    async pickJava() {
      return null
    },
    async pickGameDir() {
      return null
    },
    async openGameDir() {},
    async openUrl(url) {
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    async openLogs() {},
    async getSystemInfo() {
      return {
        totalMemoryMb: 16_384,
        platform: 'preview',
        arch: 'x64',
        appVersion: '1.0.278-preview'
      }
    },

    windowMinimize() {},
    windowToggleMaximize() {},
    windowClose() {}
  }
}
