import type { LauncherState, Phase } from '../../../shared/types'
import { Icon } from './Icons'

const STEPS: Array<{ phase: Phase; label: string }> = [
  { phase: 'checking', label: 'Checking installation' },
  { phase: 'java', label: 'Java runtime' },
  { phase: 'vanilla', label: 'Minecraft 1.21.11' },
  { phase: 'fabric', label: 'Fabric Loader' },
  { phase: 'mods', label: 'Limyrx + required mods' },
  { phase: 'launching', label: 'Starting game' }
]

export function LaunchOverlay({
  state,
  onCancel
}: {
  state: LauncherState
  onCancel: () => void
}) {
  const { progress } = state
  const activeIndex = STEPS.findIndex((step) => step.phase === progress.phase)
  const percent =
    progress.percent === null ? null : Math.max(0, Math.min(100, Math.round(progress.percent * 100)))

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Launching Minecraft">
      <div className="modal launch-modal">
        <h2>{progress.phase === 'launching' ? 'Starting Limyrx' : 'Preparing Limyrx'}</h2>
        <p>{progress.message}</p>

        <div className="phase-list">
          {STEPS.map((step, index) => {
            const status =
              activeIndex === -1 || index < activeIndex
                ? 'done'
                : index === activeIndex
                  ? 'active'
                  : ''
            return (
              <div key={step.phase} className={`phase ${status}`}>
                <span className="marker">
                  {status === 'done' ? <Icon name="check" size={13} /> : <Icon name="chevron" size={12} />}
                </span>
                {step.label}
                {status === 'active' && progress.detail ? (
                  <span className="detail">{progress.detail}</span>
                ) : null}
              </div>
            )
          })}
        </div>

        <div className={`progress-track${percent === null ? ' indeterminate' : ''}`}>
          <div className="bar" style={percent === null ? undefined : { width: `${percent}%` }} />
        </div>
        <div className="progress-meta">
          <span>{progress.message}</span>
          <span>{percent === null ? 'Working…' : `${percent}%`}</span>
        </div>

        {state.logs.length ? (
          <div className="logs">
            {state.logs.slice(-7).map((line, index) => (
              <div key={`${index}-${line}`} className={line.startsWith('!') ? 'err' : undefined}>
                {line}
              </div>
            ))}
          </div>
        ) : null}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel launch
          </button>
        </div>
      </div>
    </div>
  )
}
