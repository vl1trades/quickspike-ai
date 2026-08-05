import { useSpeedUnit } from '../lib/SpeedUnitContext'
import type { SpeedUnit } from '../lib/units'
import styles from './UnitToggle.module.css'

const OPTIONS: { value: SpeedUnit; label: string }[] = [
  { value: 'mph', label: 'mph' },
  { value: 'kmh', label: 'km/h' },
]

// Small segmented mph / km/h switch. Purely a display preference — speeds are
// always stored and computed in mph (see lib/units).
//
// The selected state is a sliding pill rather than a swapped background
// colour: with only two options, animating the indicator across makes the
// change legible at a glance in a top bar the eye isn't focused on.
export function UnitToggle() {
  const { unit, setUnit } = useSpeedUnit()
  const activeIndex = OPTIONS.findIndex((option) => option.value === unit)

  return (
    <div role="group" aria-label="Speed unit" className={styles.toggle}>
      <span
        className={styles.indicator}
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
        aria-hidden="true"
      />
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={unit === option.value}
          onClick={() => setUnit(option.value)}
          className={`${styles.option} ${unit === option.value ? styles.active : ''}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
