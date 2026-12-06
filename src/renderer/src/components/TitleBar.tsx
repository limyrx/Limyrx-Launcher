import logoMark from '../assets/branding/logo-mark.png'
import { api } from '../lib/api'
import { Icon } from './Icons'

export function TitleBar() {
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <img src={logoMark} alt="" />
        Limyrx Launcher
      </div>
      <div className="window-controls">
        <button type="button" aria-label="Minimize" onClick={() => api.windowMinimize()}>
          <Icon name="min" size={15} />
        </button>
        <button type="button" aria-label="Maximize" onClick={() => api.windowToggleMaximize()}>
          <Icon name="max" size={13} />
        </button>
        <button type="button" className="close" aria-label="Close" onClick={() => api.windowClose()}>
          <Icon name="close" size={15} />
        </button>
      </div>
    </header>
  )
}
