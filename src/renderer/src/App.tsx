import { useCallback, useEffect, useState } from 'react'
import type { DeviceCodeInfo, InstallResult, LauncherState, LauncherUpdate, Settings } from '../../shared/types'
import logoMark from './assets/branding/logo-mark.png'
import { Icon } from './components/Icons'
import { LaunchOverlay } from './components/LaunchOverlay'
import { LoadingScreen } from './components/LoadingScreen'
import { LoginModal, type LoginMode } from './components/LoginModal'
import { Sidebar, type Tab } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { api } from './lib/api'
import { Home } from './views/Home'
import { News } from './views/News'
import { SettingsView } from './views/Settings'

const BUSY_PHASES = ['checking', 'java', 'vanilla', 'fabric', 'mods', 'launching']
type Toast = { kind: 'error' | 'success'; text: string }
type SystemInfo = { totalMemoryMb: number; platform: string; arch: string; appVersion: string }

export default function App() {
  const [state, setState] = useState<LauncherState | null>(null)
  const [tab, setTab] = useState<Tab>('home')
  const [loginOpen, setLoginOpen] = useState(false)
  // Offline (type-a-name) sign-in is the default way to play Limyrx.
  const [loginMode, setLoginMode] = useState<LoginMode>('offline')
  const [offlineBusy, setOfflineBusy] = useState(false)
  const [deviceCode, setDeviceCode] = useState<DeviceCodeInfo | null>(null)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null)
  const [booting, setBooting] = useState(true)
  const handleBootDone = useCallback(() => setBooting(false), [])

  useEffect(() => {
    let alive = true
    void api.getState().then((value) => {
      if (alive) setState(value)
    })
    const offState = api.onState((value) => setState(value))
    const offCode = api.onDeviceCode((info) => {
      setDeviceCode(info)
      setLoginError(null)
    })
    void api.getSystemInfo().then((info) => {
      if (alive) setSystemInfo(info)
    })
    return () => {
      alive = false
      offState()
      offCode()
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4500)
    return () => window.clearTimeout(timer)
  }, [toast])

  const openLogin = async (mode: LoginMode = 'offline') => {
    setLoginMode(mode)
    setLoginError(null)
    setLoginOpen(true)
    if (mode !== 'microsoft') {
      void api.cancelLogin()
      return
    }
    try {
      const result = await api.login()
      if (result.ok) {
        setLoginOpen(false)
        setDeviceCode(null)
        setToast({ kind: 'success', text: `Signed in as ${result.account.name}.` })
      } else {
        setLoginError(result.error)
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : String(error))
    }
  }

  const changeLoginMode = (next: LoginMode) => {
    // Stop a pending device-code poll so it cannot overwrite an offline session.
    if (loginMode === 'microsoft' && next !== 'microsoft') void api.cancelLogin()
    setLoginError(null)
    setLoginMode(next)
  }

  const submitOffline = async (name: string) => {
    void api.cancelLogin()
    setOfflineBusy(true)
    setLoginError(null)
    try {
      const result = await api.loginOffline(name)
      if (result.ok) {
        setLoginOpen(false)
        setToast({ kind: 'success', text: `Playing offline as ${result.account.name}.` })
      } else {
        setLoginError(result.error)
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : String(error))
    } finally {
      setOfflineBusy(false)
    }
  }

  const cancelLogin = async () => {
    await api.cancelLogin()
    setLoginOpen(false)
    setDeviceCode(null)
    setLoginError(null)
  }

  const doLaunch = async () => {
    try {
      const result = await api.launch()
      if (!result.ok) setToast({ kind: 'error', text: result.error })
    } catch (error) {
      setToast({
        kind: 'error',
        text: error instanceof Error ? error.message : String(error)
      })
    }
  }

  const showOverlay = Boolean(state && BUSY_PHASES.includes(state.progress.phase))

  return (
    <div className="window">
      {state ? (
        <>
          <TitleBar />
          <div className="content">
            <Sidebar tab={tab} onTab={setTab} state={state} />
            <main className="main">
              {tab === 'home' ? (
                <Home
                  state={state}
                  onLogin={() => void openLogin()}
                  onMicrosoftLogin={() => void openLogin('microsoft')}
                  onOfflineLogin={() => void openLogin('offline')}
                  onLogout={async () => {
                    await api.logout()
                    setToast({ kind: 'success', text: 'Signed out.' })
                  }}
                  onLaunch={() => void doLaunch()}
                  onOpenGameDir={() => void api.openGameDir()}
                  onRefreshUpdate={async () => {
                    await api.refreshUpdate()
                    setToast({ kind: 'success', text: 'Update feed checked.' })
                  }}
                  onInstallLauncherUpdate={(update) => api.installLauncherUpdate(update)}
                  onOpenUrl={(url) => void api.openUrl(url)}
                />
              ) : null}

              {tab === 'news' ? (
                <News
                  state={state}
                  onOpenUrl={(url) => void api.openUrl(url)}
                  onInstallLauncherUpdate={(update) => api.installLauncherUpdate(update)}
                />
              ) : null}

              {tab === 'settings' ? (
                <SettingsView
                  state={state}
                  systemInfo={systemInfo}
                  onSave={(settings: Settings) => {
                    void api.updateSettings(settings).then(() => {
                      setToast({ kind: 'success', text: 'Settings saved.' })
                    })
                  }}
                  onPickJava={() => api.pickJava()}
                  onPickGameDir={() => api.pickGameDir()}
                  onOpenGameDir={() => void api.openGameDir()}
                  onOpenLogs={() => void api.openLogs()}
                />
              ) : null}
            </main>
          </div>

          <LoginModal
            open={loginOpen}
            mode={loginMode}
            onModeChange={changeLoginMode}
            deviceCode={deviceCode}
            error={loginError}
            busy={offlineBusy}
            onCancel={() => void cancelLogin()}
            onOpenUrl={(url) => void api.openUrl(url)}
            onOfflineLogin={(name) => void submitOffline(name)}
          />

          {showOverlay ? (
            <LaunchOverlay state={state} onCancel={() => void api.cancelLaunch()} />
          ) : null}

          {toast ? (
            <div className="toast-wrap">
              <div className={`toast ${toast.kind}`}>
                <span className="toast-icon">
                  <Icon name={toast.kind === 'error' ? 'alert' : 'check'} size={16} />
                </span>
                {toast.text}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="empty">
          <img src={logoMark} alt="" />
          <span>Loading Limyrx Launcher…</span>
        </div>
      )}

      {booting ? <LoadingScreen onDone={handleBootDone} /> : null}
    </div>
  )
}
