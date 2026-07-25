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
import { UnitToggle } from '../components/UnitToggle'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'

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

  if (error) return <p style={{ color: 'crimson', padding: 16 }}>{error}</p>
  if (!attempts) return <p style={{ padding: 16 }}>Loading…</p>

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Progress</h1>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <UnitToggle />
          <Link to="/record">Record</Link>
        </div>
      </div>

      {attempts.length === 0 ? (
        <p style={{ color: '#555' }}>
          No attempts yet. <Link to="/record">Record your first</Link> and your trend shows up here.
        </p>
      ) : (
        <>
          {/* Personal bests */}
          <section style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
            {Object.entries(bests).map(([type, best]) => (
              <div
                key={type}
                style={{ flex: '1 1 140px', padding: 12, border: '1px solid #e5e7eb', borderRadius: 10, background: '#fff' }}
              >
                <div style={{ fontSize: 12, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {TYPE_LABEL[type] ?? type} best
                </div>
                <div style={{ fontSize: 28, fontWeight: 800, color: '#1f2937' }}>
                  {Math.round(toDisplaySpeed(best, unit))}{' '}
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#6b7280' }}>{unitLabel(unit)}</span>
                </div>
              </div>
            ))}
          </section>

          {/* vs. last session */}
          {comparison && (
            <p style={{ marginBottom: 16, fontSize: 15 }}>
              Best this session:{' '}
              <strong>
                {Math.round(toDisplaySpeed(comparison.latestBestMph, unit))} {unitLabel(unit)}
              </strong>{' '}
              <span
                style={{
                  color: comparison.deltaMph >= 0 ? '#1a7a3a' : '#b45309',
                  fontWeight: 700,
                }}
              >
                ({comparison.deltaMph >= 0 ? '+' : ''}
                {Math.round(toDisplaySpeed(comparison.deltaMph, unit))} vs. last session)
              </span>
            </p>
          )}

          {/* Type filter */}
          <div style={{ marginBottom: 12 }}>
            {TYPE_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                style={{
                  marginRight: 8,
                  padding: '4px 12px',
                  borderRadius: 999,
                  border: '1px solid #d1d5db',
                  background: filter === f.value ? '#2563eb' : '#fff',
                  color: filter === f.value ? '#fff' : '#374151',
                  cursor: 'pointer',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Trend */}
          <section style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 15, color: '#374151' }}>Speed trend</h2>
            <SpeedTrendChart
              points={series.map((p) => ({ timestampMs: p.timestampMs, speedMph: toDisplaySpeed(p.speedMph, unit) }))}
              unitLabel={unitLabel(unit)}
              formatDate={formatDay}
            />
          </section>

          {/* History */}
          <section>
            <h2 style={{ fontSize: 15, color: '#374151' }}>History</h2>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filtered.map((a) => (
                <li key={a.id}>
                  <Link
                    to={`/result/${a.id}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      border: '1px solid #e5e7eb',
                      borderRadius: 8,
                      textDecoration: 'none',
                      color: 'inherit',
                      background: '#fff',
                    }}
                  >
                    <span>
                      <strong style={{ fontSize: 18 }}>
                        {Math.round(toDisplaySpeed(a.estimated_speed_mph, unit))} {unitLabel(unit)}
                      </strong>{' '}
                      <span style={{ color: '#6b7280' }}>{TYPE_LABEL[a.attempt_type] ?? a.attempt_type}</span>
                      {a.is_pr && (
                        <span style={{ marginLeft: 8, color: '#f59e0b', fontWeight: 700, fontSize: 13 }}>★ PR</span>
                      )}
                      {a.confidence_level === 'low' && (
                        <span style={{ marginLeft: 8, color: '#b45309', fontSize: 12 }}>low confidence</span>
                      )}
                    </span>
                    <span style={{ color: '#9ca3af', fontSize: 13, whiteSpace: 'nowrap' }}>
                      {formatDateTime(a.created_at)}
                    </span>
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
