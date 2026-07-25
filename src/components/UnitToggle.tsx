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
      style={{ display: 'inline-flex', border: '1px solid #d1d5db', borderRadius: 999, overflow: 'hidden', fontSize: 13 }}
    >
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={unit === o.value}
          onClick={() => setUnit(o.value)}
          style={{
            padding: '4px 12px',
            border: 'none',
            cursor: 'pointer',
            background: unit === o.value ? '#2563eb' : '#fff',
            color: unit === o.value ? '#fff' : '#374151',
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
