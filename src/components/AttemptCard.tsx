import { Link } from 'react-router-dom'
import type { Attempt } from '../api/attempts'
import { ATTEMPT_TYPE_LABEL } from '../lib/attemptTypes'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { speedRangeMph } from '../lib/confidence'
import { Pill } from './Primitives'
import styles from './AttemptCard.module.css'

// One recorded attempt, as a card. This is the app's equivalent of the
// reference design's match card: a timestamp header, the headline figure in
// the middle, and a strip of secondary facts along the bottom.

function formatWhen(iso: string): string {
  const date = new Date(iso)
  const now = Date.now()
  const hoursAgo = (now - date.getTime()) / 3_600_000

  if (hoursAgo < 1) return 'Just now'
  if (hoursAgo < 24) return `${Math.floor(hoursAgo)}h ago`
  if (hoursAgo < 48) return 'Yesterday'
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function AttemptCard({ attempt, style }: { attempt: Attempt; style?: React.CSSProperties }) {
  const { unit } = useSpeedUnit()
  const range = speedRangeMph(attempt.estimated_speed_mph, attempt.confidence_level)
  const speed = Math.round(toDisplaySpeed(attempt.estimated_speed_mph, unit))

  return (
    <Link
      to={`/result/${attempt.id}`}
      className={`${styles.card} ${attempt.is_pr ? styles.pr : ''}`}
      style={style}
    >
      <div className={styles.head}>
        <span className={styles.when}>{formatWhen(attempt.created_at)}</span>
        <span className={styles.type}>{ATTEMPT_TYPE_LABEL[attempt.attempt_type]}</span>
      </div>

      <div className={styles.body}>
        <div className={styles.speedBlock}>
          <span className={styles.speed}>{speed}</span>
          <span className={styles.unit}>{unitLabel(unit)}</span>
        </div>

        <div className={styles.tags}>
          {attempt.is_pr && <Pill tone="hot">★ PR</Pill>}
          {attempt.verification_status === 'verified' && <Pill tone="good">✓ Verified</Pill>}
          {attempt.verification_status === 'flagged' && <Pill tone="critical">Under review</Pill>}
        </div>
      </div>

      <div className={styles.foot}>
        {/* A low-confidence reading shows its range here rather than only a
            warning word — the number above is the midpoint, and this is what
            stops it reading as precise (PRD §7.1). */}
        {range ? (
          <span className={styles.footItem}>
            Range {Math.round(toDisplaySpeed(range.lowMph, unit))}–
            {Math.round(toDisplaySpeed(range.highMph, unit))} {unitLabel(unit)}
          </span>
        ) : (
          <span className={styles.footItem}>High confidence</span>
        )}
        {attempt.device_frame_rate && (
          <span className={styles.footItem}>{Math.round(attempt.device_frame_rate)}fps</span>
        )}
        <span className={styles.footArrow} aria-hidden="true">
          →
        </span>
      </div>
    </Link>
  )
}
