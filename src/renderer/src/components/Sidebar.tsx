import type { LauncherState } from '../../../shared/types'
import logoMark from '../assets/branding/logo-mark.png'
import { Icon, type IconName } from './Icons'

export type Tab = 'home' | 'news' | 'settings'

const NAV: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'home', label: 'Play', icon: 'home' },
  { id: 'news', label: 'Changelogs', icon: 'news' },
  { id: 'settings', label: 'Settings', icon: 'settings' }
]

export function Sidebar({
  tab,
  onTab,
  state
}: {
  tab: Tab
  onTab: (tab: Tab) => void
  state: LauncherState
}) {
  const account = state.account
  const updateAvailable = Boolean(state.update && state.installed.limyrxVersion !== state.update.version)

  return (
    <aside className="sidebar">
      <div className="brand">
        <img src={logoMark} alt="Limyrx" />
        <div>
          <div className="brand-name">Limyrx</div>
          <div className="brand-sub">Minecraft client</div>
        </div>
      </div>

      <nav className="nav">
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item${tab === item.id ? ' active' : ''}`}
            onClick={() => onTab(item.id)}
          >
            <Icon name={item.icon} size={18} />
            {item.label}
            {item.id === 'news' && updateAvailable ? <span className="badge-dot" /> : null}
          </button>
        ))}
      </nav>

      <div className="sidebar-spacer" />

      <div className="sidebar-footer">
        <div className="mini-account">
          <img
            className="head"
            src={account?.skin || logoMark}
            alt=""
            style={{ objectFit: 'cover' }}
          />
          <div className="who">
            <strong>{account?.name ?? 'Not signed in'}</strong>
            <span>
              {account
                ? account.offline
                  ? 'Offline account'
                  : 'Microsoft account'
                : 'Sign in to play'}
            </span>
          </div>
        </div>
        <div className="sidebar-note">
          <strong>Limyrx {state.update?.version ?? 'latest'}</strong>
          <br />
          Fabric 1.21.11 · Java 21+
        </div>
      </div>
    </aside>
  )
}
