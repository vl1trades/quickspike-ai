import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listMyAttempts, type Attempt, type AttemptType } from '../api/attempts'
import {
  bestSpeedByType,
  groupIntoSessions,
  latestVsPreviousSession,
  speedSeries,
} from '../lib/progressStats'
import { SpeedTrendChart } from '../components/SpeedTrendChart'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import styles from './Progress.module.css'

type TypeFilter = 'all' | AttemptType

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'serve', label: 'Serve' },
  { value: 'spike', label: 'Spike' },
]

const TYPE_LABEL: Record<string, string> = { serve: 'Serve', spike: 'Spike / Attack', hit: 'Hit' }

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function Progress() {
  const { unit } = useSpeedUnit()
  const [attempts, setAttempts] = useState<Attempt[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<TypeFilter>('all')

  useEffect(() => {
    listMyAttempts()
      .then(setAttempts)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load your history'))
  }, [])

  const filtered = useMemo(
    () => (attempts ?? []).filter((a) => filter === 'all' || a.attempt_type === filter),
    [attempts, filter],
  )

  const series = useMemo(() => speedSeries(filtered), [filtered])
  const sessions = useMemo(() => groupIntoSessions(filtered), [filtered])
  const comparison = useMemo(() => latestVsPreviousSession(sessions), [sessions])
  const bests = useMemo(() => bestSpeedByType(attempts ?? []), [attempts])

  if (error) return <p style={{ color: 'var(--critical)' }}>{error}</p>
  if (!attempts) return <p>Loading…</p>

  return (
    <div>
      <h1>Progress</h1>

      {attempts.length === 0 ? (
        <p className={styles.empty}>
          No attempts yet. <Link to="/record">Record your first</Link> and your trend shows up here.
        </p>
      ) : (
        <>
          <section className={styles.bests}>
            {Object.entries(bests).map(([type, best]) => (
              <div key={type} className={styles.bestCard}>
                <div className={styles.bestLabel}>{TYPE_LABEL[type] ?? type} best</div>
                <div className={styles.bestValue}>
                  {Math.round(toDisplaySpeed(best, unit))} <span className={styles.bestUnit}>{unitLabel(unit)}</span>
                </div>
              </div>
            ))}
          </section>

          {comparison && (
            <p className={styles.comparison}>
              Best this session:{' '}
              <strong>
                {Math.round(toDisplaySpeed(comparison.latestBestMph, unit))} {unitLabel(unit)}
              </strong>{' '}
              <span className={comparison.deltaMph >= 0 ? styles.deltaGood : styles.deltaBad}>
                ({comparison.deltaMph >= 0 ? '+' : ''}
                {Math.round(toDisplaySpeed(comparison.deltaMph, unit))} vs. last session)
              </span>
            </p>
          )}

          <div className={styles.pillRow}>
            {TYPE_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`${styles.pill} ${filter === f.value ? styles.active : ''}`}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <section className={styles.section}>
            <div className={styles.sectionTitle}>Speed trend</div>
            <SpeedTrendChart
              points={series.map((p) => ({ timestampMs: p.timestampMs, speedMph: toDisplaySpeed(p.speedMph, unit) }))}
              unitLabel={unitLabel(unit)}
              formatDate={formatDay}
            />
          </section>

          <section>
            <div className={styles.sectionTitle}>History</div>
            <ul className={styles.list}>
              {filtered.map((a) => (
                <li key={a.id}>
                  <Link to={`/result/${a.id}`} className={styles.row}>
                    <span>
                      <span className={styles.rowSpeed}>
                        {Math.round(toDisplaySpeed(a.estimated_speed_mph, unit))} {unitLabel(unit)}
                      </span>
                      <span className={styles.rowType}>{TYPE_LABEL[a.attempt_type] ?? a.attempt_type}</span>
                      {a.is_pr && <span className={styles.rowPr}>★ PR</span>}
                      {a.confidence_level === 'low' && <span className={styles.rowLowConfidence}>low confidence</span>}
                    </span>
                    <span className={styles.rowDate}>{formatDateTime(a.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
