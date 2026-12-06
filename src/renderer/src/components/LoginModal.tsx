import { useState } from 'react'
import type { DeviceCodeInfo } from '../../../shared/types'
import { Icon } from './Icons'

export type LoginMode = 'microsoft' | 'offline'

export function LoginModal({
  open,
  mode,
  onModeChange,
  deviceCode,
  error,
  busy,
  onCancel,
  onOpenUrl,
  onOfflineLogin
}: {
  open: boolean
  mode: LoginMode
  onModeChange: (mode: LoginMode) => void
  deviceCode: DeviceCodeInfo | null
  error: string | null
  busy: boolean
  onCancel: () => void
  onOpenUrl: (url: string) => void
  onOfflineLogin: (name: string) => void
}) {
  const [name, setName] = useState('')

  if (!open) return null

  const submitOffline = () => {
    if (name.trim() && !busy) onOfflineLogin(name)
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Sign in to Limyrx">
      <div className="modal">
        <div className="login-tabs" role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'microsoft'}
            className={`login-tab ${mode === 'microsoft' ? 'active' : ''}`}
            onClick={() => onModeChange('microsoft')}
          >
            <span className="ms-logo">
              <i />
              <i />
              <i />
              <i />
            </span>
            Microsoft
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'offline'}
            className={`login-tab ${mode === 'offline' ? 'active' : ''}`}
            onClick={() => onModeChange('offline')}
          >
            <Icon name="user" size={14} />
            Offline (cracked)
          </button>
        </div>

        {mode === 'microsoft' ? (
          <>
            <h2>Sign in with Microsoft</h2>
            <p>
              Limyrx uses your Microsoft account to create a valid Minecraft session. No password is
              entered in the launcher.
            </p>

            {deviceCode ? (
              <>
                <div className="device-code">
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--faint)', marginBottom: 4 }}>Your code</div>
                    <strong>{deviceCode.userCode}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => onOpenUrl(deviceCode.verificationUri)}
                  >
                    Open sign-in page
                    <Icon name="external" size={14} />
                  </button>
                </div>
                <p style={{ marginTop: 0 }}>
                  Enter the code at{' '}
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onOpenUrl(deviceCode.verificationUri)}
                  >
                    {deviceCode.verificationUri.replace('https://', '')}
                  </button>
                  , then approve the sign-in.
                </p>
              </>
            ) : (
              <p style={{ color: 'var(--accent-hi)' }}>Requesting a sign-in code…</p>
            )}

            <ol className="login-steps">
              <li>Open the sign-in page and enter the code shown above.</li>
              <li>Approve access to your Xbox profile.</li>
              <li>Return here — the launcher finishes sign-in automatically.</li>
            </ol>
          </>
        ) : (
          <>
            <h2>Play offline</h2>
            <p>
              Type the name you want to use. No Microsoft account or password needed — the session is
              created locally on this device.
            </p>

            <label className="offline-label" htmlFor="offline-name">
              Your name
            </label>
            <input
              id="offline-name"
              className="input"
              autoFocus
              maxLength={16}
              value={name}
              placeholder="e.g. Steve"
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitOffline()
              }}
            />
            <div className="offline-hint">1–16 characters. You can change it any time by signing out.</div>

            <div className="offline-note">
              <Icon name="info" size={14} />
              <span>
                Offline sessions work in singleplayer and on offline/cracked servers. Official servers
                that require a paid account will reject them.
              </span>
            </div>
          </>
        )}

        {error ? (
          <p style={{ color: 'var(--danger)', marginTop: 12 }}>
            <Icon name="alert" size={14} /> {error}
          </p>
        ) : null}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          {mode === 'offline' ? (
            <button
              type="button"
              className="btn primary"
              disabled={!name.trim() || busy}
              onClick={submitOffline}
            >
              {busy ? <span className="spinner" /> : <Icon name="play" size={14} />}
              Play offline
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
