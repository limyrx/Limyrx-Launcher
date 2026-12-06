import type { InstallResult, LauncherState, LauncherUpdate } from '../../../shared/types'
import { LIMYRX_API, MC_VERSION } from '../../../shared/types'
import { Icon } from '../components/Icons'
import logoMark from '../assets/branding/logo-mark.png'

const BUSY_PHASES = ['checking', 'java', 'vanilla', 'fabric', 'mods', 'launching']

export function Home({
  state,
  onLogin,
  onMicrosoftLogin,
  onOfflineLogin,
  onLogout,
  onLaunch,
  onOpenGameDir,
  onRefreshUpdate,
  onInstallLauncherUpdate,
  onOpenUrl
}: {
  state: LauncherState
  onLogin: () => void
  onMicrosoftLogin: () => void
  onOfflineLogin: () => void
  onLogout: () => void
  onLaunch: () => void
  onOpenGameDir: () => void
  onRefreshUpdate: () => void
  onInstallLauncherUpdate: (update: LauncherUpdate) => Promise<InstallResult>
  onOpenUrl: (url: string) => void
}) {
  const account = state.account
  const busy = BUSY_PHASES.includes(state.progress.phase)
  const playLabel = !account
    ? 'Play offline or sign in'
    : state.running
      ? 'Game running'
      : busy
        ? 'Preparing…'
        : 'Play Limyrx'

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Welcome back</h1>
          <p>Everything you need for Limyrx, in one place.</p>
        </div>
        <div className="chip-row">
          <span className="chip accent">
            <span className="dot" /> Minecraft {MC_VERSION}
          </span>
          <span className="chip">Fabric {state.installed.fabricVersion ?? '—'}</span>
          <span className={`chip ${state.java.ready ? '' : 'gold'}`}>
            <span className="dot" /> Java {state.java.major ?? '—'}
          </span>
        </div>
      </div>

      <section className="card hero">
        <div className="hero-copy">
          <div className="eyebrow">Limyrx Client</div>
          <h2>
            Play your way, <span className="accent">beautifully.</span>
          </h2>
          <p>
            A refined Minecraft experience with motion blur, cosmetics and a clean Fabric mod setup.
            The launcher installs and updates everything for you.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="play-btn"
              disabled={busy || state.running}
              onClick={account ? onLaunch : onLogin}
            >
              {busy ? <span className="spinner" /> : <Icon name="play" size={19} />}
              {playLabel}
            </button>
            <button type="button" className="secondary-btn" onClick={onOpenGameDir}>
              <Icon name="folder" size={16} />
              Game folder
            </button>
          </div>
        </div>

        <div className="account-card">
          {account ? (
            <>
              <div className="head-row">
                <img className="head" src={account.skin || logoMark} alt="" style={{ objectFit: 'cover' }} />
                <div style={{ minWidth: 0 }}>
                  <div className="name">{account.name}</div>
                  <div className="type">
                    {account.offline ? (
                      <Icon name="user" size={13} />
                    ) : (
                      <span className="ms-logo">
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                    {account.offline ? 'Offline account (cracked)' : 'Microsoft account'}
                  </div>
                </div>
              </div>
              <div className="account-meta">
                <span>Session</span>
                <strong>
                  {account.offline ? 'Offline — never expires' : `Valid until ${formatExpiry(account.expiresAt)}`}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" className="btn small danger" onClick={onLogout}>
                  <Icon name="logout" size={14} />
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <div className="signed-out">
              <img className="head" src={logoMark} alt="" />
              <p>
                Type a name to play offline, or sign in with Microsoft for a premium session.
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" className="btn primary small" onClick={onOfflineLogin}>
                  <Icon name="user" size={14} />
                  Play offline
                </button>
                <button type="button" className="btn small" onClick={onMicrosoftLogin}>
                  <span className="ms-logo">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  Microsoft
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="grid-3">
        <div className="card stat">
          <div className="label">
            <Icon name="shield" size={14} /> Limyrx
          </div>
          <div className="value">{state.installed.limyrxVersion ?? 'Not installed'}</div>
          <div className="hint">Latest on server: {state.update?.version ?? 'unavailable'}</div>
        </div>
        <div className="card stat">
          <div className="label">
            <Icon name="server" size={14} /> Fabric Loader
          </div>
          <div className="value">{state.installed.fabricVersion ?? 'Not installed'}</div>
          <div className="hint">Required by the client</div>
        </div>
        <div className="card stat">
          <div className="label">
            <Icon name="java" size={14} /> Java runtime
          </div>
          <div className="value">Java {state.java.major ?? '—'}</div>
          <div className="hint">
            {state.java.ready ? `Heap limit ${state.settings.memoryMb} MB` : 'Java 21+ required'}
          </div>
        </div>
      </div>

      {state.update ? (
        <section className="card update-card">
          <div className="left">
            <h3>
              <Icon name="spark" size={17} /> Limyrx {state.update.version} is available
            </h3>
            <div className="notes">{state.update.notes || 'No release notes published.'}</div>
          </div>
          <div className="right">
            <button type="button" className="btn small" onClick={onRefreshUpdate}>
              <Icon name="refresh" size={14} />
              Check again
            </button>
            <button type="button" className="link-btn" onClick={() => onOpenUrl(LIMYRX_API)}>
              View release notes
            </button>
          </div>
        </section>
      ) : null}

      {state.launcherUpdate && state.installedLauncherVersion !== state.launcherUpdate.version ? (
        <section className="card update-card">
          <div className="left">
            <h3>
              <Icon name="download" size={17} /> Limyrx Client {state.launcherUpdate.version} launcher is
              available
            </h3>
            <div className="notes">{state.launcherUpdate.notes || 'The launcher will install the new build on restart.'}</div>
          </div>
          <div className="right">
            <button
              type="button"
              className="btn small"
              disabled={busy || state.running}
              onClick={() => void onInstallLauncherUpdate(state.launcherUpdate as LauncherUpdate)}
            >
              <Icon name="download" size={14} />
              Update now
            </button>
            <button type="button" className="link-btn" onClick={() => onOpenUrl(LIMYRX_API)}>
              View release notes
            </button>
          </div>
        </section>
      ) : null}
    </>
  )
}

function formatExpiry(expiresAt: number): string {
  const date = new Date(expiresAt)
  if (Number.isNaN(date.getTime())) return 'unknown'
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
