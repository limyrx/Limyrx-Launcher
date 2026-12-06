import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { LauncherState, Settings } from '../../../shared/types'
import { Icon } from '../components/Icons'

type SystemInfo = {
  totalMemoryMb: number
  platform: string
  arch: string
  appVersion: string
}

export function SettingsView({
  state,
  systemInfo,
  onSave,
  onPickJava,
  onPickGameDir,
  onOpenGameDir,
  onOpenLogs
}: {
  state: LauncherState
  systemInfo: SystemInfo | null
  onSave: (settings: Settings) => void
  onPickJava: () => Promise<string | null>
  onPickGameDir: () => Promise<string | null>
  onOpenGameDir: () => void
  onOpenLogs: () => void
}) {
  const settingsKey = JSON.stringify(state.settings)
  const [draft, setDraft] = useState<Settings>(() => JSON.parse(settingsKey) as Settings)
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef<number | null>(null)

  useEffect(() => {
    setDraft(JSON.parse(settingsKey) as Settings)
  }, [settingsKey])

  useEffect(() => {
    return () => {
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current)
    }
  }, [])

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  const save = () => {
    onSave(draft)
    setSaved(true)
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setSaved(false), 1800)
  }

  const memoryPercent = Math.round(((draft.memoryMb - 1024) / (32768 - 1024)) * 100)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Tune the launcher and how Minecraft runs on this device.</p>
        </div>
        <span className={`saved-pill${saved ? ' show' : ''}`}>
          <Icon name="check" size={13} /> Saved
        </span>
      </div>

      <div className="settings-grid">
        <div className="settings-col">
          <section className="card pad">
            <h3 className="card-title">
              <span className="icon"><Icon name="memory" size={16} /></span>
              Performance
            </h3>

            <div className="field">
              <label htmlFor="memory">
                Memory allocation <span className="value">{draft.memoryMb} MB</span>
              </label>
              <input
                id="memory"
                className="range"
                type="range"
                min={1024}
                max={32768}
                step={512}
                value={draft.memoryMb}
                style={{ '--fill': `${memoryPercent}%` } as CSSProperties}
                onChange={(event) => update('memoryMb', Number(event.target.value))}
              />
              <div className="hint">
                About half of your {systemInfo ? `${systemInfo.totalMemoryMb} MB` : 'system'} memory is
                recommended. Minecraft 1.21.11 needs at least 2 GB.
              </div>
            </div>

            <div className="field">
              <label htmlFor="jvm">JVM arguments</label>
              <textarea
                id="jvm"
                className="input"
                value={draft.jvmArgs}
                spellCheck={false}
                onChange={(event) => update('jvmArgs', event.target.value)}
              />
              <div className="hint">Applied before Minecraft starts. Leave the G1GC defaults for best results.</div>
            </div>
          </section>

          <section className="card pad">
            <h3 className="card-title">
              <span className="icon"><Icon name="java" size={16} /></span>
              Java runtime
            </h3>
            <div className="field">
              <label htmlFor="java">Java executable</label>
              <div className="input-row">
                <input
                  id="java"
                  className="input"
                  value={draft.javaPath ?? ''}
                  placeholder="Auto-detect (Java 21+)"
                  spellCheck={false}
                  onChange={(event) => update('javaPath', event.target.value || null)}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const selected = await onPickJava()
                    if (selected) update('javaPath', selected)
                  }}
                >
                  Browse
                </button>
              </div>
              <div className="hint">Requires Java 21 or newer. Leave empty to use the installed or bundled runtime.</div>
            </div>
            <div className="status-line">
              <span className={`dot${state.java.ready ? '' : ' bad'}`} />
              {state.java.ready
                ? `Detected Java ${state.java.major} · ${state.java.path}`
                : 'No compatible Java found — the launcher will install one on play.'}
            </div>
          </section>
        </div>

        <div className="settings-col">
          <section className="card pad">
            <h3 className="card-title">
              <span className="icon"><Icon name="folder" size={16} /></span>
              Game directory
            </h3>
            <div className="field">
              <label htmlFor="gameDir">Where Limyrx stores its files</label>
              <div className="input-row">
                <input
                  id="gameDir"
                  className="input"
                  value={draft.gameDir}
                  spellCheck={false}
                  onChange={(event) => update('gameDir', event.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const selected = await onPickGameDir()
                    if (selected) update('gameDir', selected)
                  }}
                >
                  Browse
                </button>
              </div>
              <div className="hint">Default: ~/.limyrx. Kept separate from your vanilla Minecraft install.</div>
            </div>
            <div className="row-between">
              <button type="button" className="btn small" onClick={onOpenGameDir}>
                <Icon name="folder" size={14} /> Open folder
              </button>
              <button type="button" className="btn small" onClick={onOpenLogs}>
                <Icon name="news" size={14} /> View logs
              </button>
            </div>
          </section>

          <section className="card pad">
            <h3 className="card-title">
              <span className="icon"><Icon name="settings" size={16} /></span>
              Launcher behavior
            </h3>
            <div className="field row-between">
              <div>
                <label style={{ display: 'block' }}>Auto-check updates</label>
                <div className="hint">Check the Limyrx mod and launcher feeds on startup, install new versions automatically.</div>
              </div>
              <button
                type="button"
                className={`toggle${draft.autoUpdate ? ' on' : ''}`}
                aria-label="Auto-check updates"
                aria-pressed={draft.autoUpdate}
                onClick={() => update('autoUpdate', !draft.autoUpdate)}
              />
            </div>
            <div className="field row-between">
              <div>
                <label style={{ display: 'block' }}>Keep launcher open</label>
                <div className="hint">Otherwise the launcher hides while the game is running.</div>
              </div>
              <button
                type="button"
                className={`toggle${draft.keepLauncherOpen ? ' on' : ''}`}
                aria-label="Keep launcher open"
                aria-pressed={draft.keepLauncherOpen}
                onClick={() => update('keepLauncherOpen', !draft.keepLauncherOpen)}
              />
            </div>
            <div className="field">
              <label htmlFor="clientId">Microsoft client ID (advanced)</label>
              <input
                id="clientId"
                className="input"
                value={draft.msClientId}
                placeholder="Use the official Minecraft title ID"
                spellCheck={false}
                onChange={(event) => update('msClientId', event.target.value)}
              />
              <div className="hint">Only change this if you have your own Azure app registration.</div>
            </div>
          </section>

          <button type="button" className="btn primary" style={{ width: '100%' }} onClick={save}>
            <Icon name="check" size={16} />
            Save settings
          </button>

          <div className="status-line" style={{ marginTop: 4 }}>
            <span className="dot" />
            {systemInfo
              ? `Limyrx ${systemInfo.appVersion} · ${systemInfo.platform} ${systemInfo.arch}`
              : 'Limyrx launcher'}
          </div>
        </div>
      </div>
    </>
  )
}
