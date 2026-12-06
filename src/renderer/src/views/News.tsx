import { useState } from 'react'
import type { InstallResult, LauncherState, LauncherUpdate } from '../../../shared/types'
import { LIMYRX_API, MC_VERSION } from '../../../shared/types'
import { Icon } from '../components/Icons'

type ChangelogTab = 'client' | 'launcher'

export function News({
  state,
  onOpenUrl,
  onInstallLauncherUpdate
}: {
  state: LauncherState
  onOpenUrl: (url: string) => void
  onInstallLauncherUpdate: (update: LauncherUpdate) => Promise<InstallResult>
}) {
  const [tab, setTab] = useState<ChangelogTab>('client')

  const version = state.update?.version ?? state.installed.limyrxVersion ?? 'latest'
  const clientNotes = state.update?.notes?.split(/\n+/).map((n) => n.trim()).filter(Boolean) ?? []

  const launcherVersion = state.installedLauncherVersion ?? state.launcherUpdate?.version ?? 'latest'
  const launcherNotes = state.launcherUpdate?.notes?.split(/\n+/).map((n) => n.trim()).filter(Boolean) ?? []

  const updateAvailable =
    Boolean(state.launcherUpdate) && state.installedLauncherVersion !== state.launcherUpdate?.version

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Changelogs</h1>
          <p>Release notes and updates from the Limyrx team.</p>
        </div>
        <div className="chip-row">
          <span className="chip accent">
            <Icon name="globe" size={13} /> api.limyrx.online
          </span>
        </div>
      </div>

      <div className="changelog-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'client'}
          className={`changelog-tab${tab === 'client' ? ' active' : ''}`}
          onClick={() => setTab('client')}
        >
          <Icon name="spark" size={14} /> Client changelog
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'launcher'}
          className={`changelog-tab${tab === 'launcher' ? ' active' : ''}`}
          onClick={() => setTab('launcher')}
        >
          <Icon name="download" size={14} /> Launcher changelog
        </button>
      </div>

      {tab === 'client' ? (
        <div className="news-list">
          <article className="card news-item">
            <div className="meta">
              <span className="version-tag">{version}</span>
              <span>Latest client release</span>
            </div>
            <h3>What’s new in Limyrx {version}</h3>
            {clientNotes.length ? (
              <div className="body">{clientNotes.map((note) => `• ${note}`).join('\n')}</div>
            ) : (
              <div className="body">No release notes are available for this build yet.</div>
            )}
            <div style={{ marginTop: 14 }}>
              <button type="button" className="btn small" onClick={() => onOpenUrl(LIMYRX_API)}>
                Read more
                <Icon name="external" size={14} />
              </button>
            </div>
          </article>

          <article className="card news-item">
            <div className="meta">
              <span className="version-tag">Fabric</span>
              <span>Client requirements</span>
            </div>
            <h3>Built for Minecraft {MC_VERSION}</h3>
            <div className="body">
              Limyrx runs on Fabric Loader with Fabric API and Fabric Language Kotlin. The launcher
              installs all three automatically, so you only need to press Play.
            </div>
          </article>
        </div>
      ) : (
        <div className="news-list">
          <article className="card news-item">
            <div className="meta">
              <span className="version-tag">{launcherVersion}</span>
              <span>Latest launcher release</span>
            </div>
            <h3>What’s new in Limyrx Client {launcherVersion}</h3>
            {launcherNotes.length ? (
              <div className="body">{launcherNotes.map((note) => `• ${note}`).join('\n')}</div>
            ) : (
              <div className="body">No release notes are available for this build yet.</div>
            )}
          </article>

          {updateAvailable && state.launcherUpdate ? (
            <article className="card news-item update-card">
              <div className="meta">
                <span className="version-tag">{state.launcherUpdate.version}</span>
                <span>Limyrx Client launcher update available</span>
              </div>
              <h3>Limyrx Client {state.launcherUpdate.version} is ready</h3>
              <div className="body">{state.launcherUpdate.notes || 'The launcher will install the new build on restart.'}</div>
              <div style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="btn small primary"
                  disabled={Boolean(state.progress?.phase && ['launching', 'running'].includes(state.progress.phase))}
                  onClick={() => void onInstallLauncherUpdate(state.launcherUpdate as LauncherUpdate)}
                >
                  <Icon name="download" size={14} /> Update now
                </button>
              </div>
            </article>
          ) : null}
        </div>
      )}
    </>
  )
}
