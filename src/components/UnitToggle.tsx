import { useSpeedUnit } from '../lib/SpeedUnitContext'
import type { SpeedUnit } from '../lib/units'

const OPTIONS: { value: SpeedUnit; label: string }[] = [
  { value: 'mph', label: 'mph' },
  { value: 'kmh', label: 'km/h' },
]

// Small segmented mph / km/h switch. Purely a display preference.
export function UnitToggle() {
  const { unit, setUnit } = useSpeedUnit()
  return (
    <div
      role="group"
      aria-label="Speed unit"
      style={{
        display: 'inline-flex',
        border: '1px solid var(--border)',
        borderRadius: 999,
        overflow: 'hidden',
        fontSize: 13,
        background: 'var(--surface)',
      }}
    >
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={unit === o.value}
          onClick={() => setUnit(o.value)}
          style={{
            padding: '5px 12px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            background: unit === o.value ? 'var(--accent)' : 'transparent',
            color: unit === o.value ? 'var(--accent-ink)' : 'var(--ink-secondary)',
            transition: 'background 0.15s ease, color 0.15s ease',
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
