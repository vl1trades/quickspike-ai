import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStats } from '../lib/StatsContext'
import {
  DATE_RANGE_LABEL,
  filterByDateRange,
  groupIntoSessions,
  latestVsPreviousSession,
  latestVsSession,
  speedSeries,
  type DateRangeKey,
} from '../lib/progressStats'
import { SpeedTrendChart } from '../components/SpeedTrendChart'
import { AttemptCard } from '../components/AttemptCard'
import { Sheet } from '../components/Sheet'
import { Button, ChipRow, EmptyState, SectionHeader, Skeleton } from '../components/Primitives'
import { staggerStyle } from '../components/PageTransition'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { ATTEMPT_TYPES, ATTEMPT_TYPE_LABEL, type AttemptType } from '../lib/attemptTypes'
import styles from './Progress.module.css'

type TypeFilter = 'all' | AttemptType

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...ATTEMPT_TYPES.map((value) => ({ value: value as TypeFilter, label: ATTEMPT_TYPE_LABEL[value] })),
]

const RANGE_OPTIONS: { value: DateRangeKey; label: string }[] = (
  ['7d', '30d', '90d', 'all'] as DateRangeKey[]
).map((value) => ({ value, label: DATE_RANGE_LABEL[value] }))

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function formatSessionDay(dateKey: string): string {
  // Parsed as local noon so the label can't slip a day via timezone rounding.
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function Progress() {
  const { attempts, loading, error } = useStats()
  const { unit } = useSpeedUnit()
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [range, setRange] = useState<DateRangeKey>('30d')
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareKey, setCompareKey] = useState<string | null>(null)

  const nowMs = useMemo(() => Date.now(), [])

  const filtered = useMemo(() => {
    const byType = (attempts ?? []).filter(
      (a) => typeFilter === 'all' || a.attempt_type === typeFilter,
    )
    return filterByDateRange(byType, range, nowMs)
  }, [attempts, typeFilter, range, nowMs])

  const series = useMemo(() => speedSeries(filtered), [filtered])
  const sessions = useMemo(() => groupIntoSessions(filtered), [filtered])

  // Default comparison is "vs. last session"; picking a session from the sheet
  // switches to the arbitrary comparison PRD §7.2 also asks for.
  const comparison = useMemo(
    () => (compareKey ? latestVsSession(sessions, compareKey) : latestVsPreviousSession(sessions)),
    [sessions, compareKey],
  )

  const rangeBest = useMemo(
    () => (filtered.length > 0 ? Math.max(...filtered.map((a) => a.estimated_speed_mph)) : null),
    [filtered],
  )

  if (error) {
    return <EmptyState title="Couldn't load your history" body={error} />
  }

  if (loading || attempts === null) {
    return (
      <div className={styles.loading}>
        <Skeleton height={26} width="40%" radius={8} />
        <Skeleton height={44} radius={14} />
        <Skeleton height={230} radius={20} />
        <Skeleton height={90} radius={20} />
      </div>
    )
  }

  if (attempts.length === 0) {
    return (
      <div className={styles.page}>
        <h1>Progress</h1>
        <EmptyState
          title="No history yet"
          body="Record an attempt and your trend, sessions, and personal records all start filling in here."
          action={
            <Link to="/record">
              <Button>Record your first</Button>
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Progress</h1>
        <p className={styles.subtitle}>
          {filtered.length} attempt{filtered.length === 1 ? '' : 's'} in the last{' '}
          {DATE_RANGE_LABEL[range].toLowerCase()}
        </p>
      </header>

      <ChipRow options={TYPE_OPTIONS} value={typeFilter} onChange={setTypeFilter} label="Attempt type" />
      <div className={styles.rangeRow}>
        <ChipRow options={RANGE_OPTIONS} value={range} onChange={setRange} label="Date range" />
      </div>

      {/* --- session comparison (PRD §7.2) --- */}
      <section className={styles.compare}>
        <div className={styles.compareHead}>
          <span className={styles.compareLabel}>
            {compareKey ? `vs. ${formatSessionDay(compareKey)}` : 'vs. last session'}
          </span>
          <button
            type="button"
            className={styles.compareSwitch}
            onClick={() => setCompareOpen(true)}
            disabled={sessions.length < 2}
          >
            Change
          </button>
        </div>

        {comparison ? (
          <div className={styles.compareBody}>
            <div className={styles.compareValue}>
              {Math.round(toDisplaySpeed(comparison.latestBestMph, unit))}
              <span className={styles.compareUnit}>{unitLabel(unit)}</span>
            </div>
            <div
              className={`${styles.delta} ${comparison.deltaMph >= 0 ? styles.deltaUp : styles.deltaDown}`}
            >
              {comparison.deltaMph >= 0 ? '▲' : '▼'}{' '}
              {Math.abs(Math.round(toDisplaySpeed(comparison.deltaMph, unit)))} {unitLabel(unit)}
              <span className={styles.deltaFrom}>
                from {Math.round(toDisplaySpeed(comparison.previousBestMph, unit))}
              </span>
            </div>
          </div>
        ) : (
          <p className={styles.compareEmpty}>
            Record on another day to start comparing sessions.
          </p>
        )}
      </section>

      {/* --- trend --- */}
      <SectionHeader title="Speed trend" />
      <div className={styles.chartCard}>
        <SpeedTrendChart
          points={series.map((point) => ({
            ...point,
            speedMph: toDisplaySpeed(point.speedMph, unit),
          }))}
          unitLabel={unitLabel(unit)}
          formatDate={formatDay}
        />
        {rangeBest !== null && (
          <p className={styles.chartFoot}>
            Best in range: <strong>{Math.round(toDisplaySpeed(rangeBest, unit))} {unitLabel(unit)}</strong>
            {' · '}
            <span className={styles.prKey}>● PRs marked</span>
          </p>
        )}
      </div>

      {/* --- history --- */}
      <SectionHeader title="History" />
      {filtered.length === 0 ? (
        <EmptyState
          title="Nothing in this range"
          body="Try a wider date range or a different attempt type."
          action={
            <Button variant="secondary" onClick={() => setRange('all')}>
              Show all time
            </Button>
          }
        />
      ) : (
        <div className={styles.history}>
          {sessions.map((session) => (
            <section key={session.dateKey} className={styles.session}>
              <div className={styles.sessionHead}>
                <span className={styles.sessionDate}>{formatSessionDay(session.dateKey)}</span>
                <span className={styles.sessionBest}>
                  best {Math.round(toDisplaySpeed(session.bestSpeedMph, unit))} {unitLabel(unit)}
                </span>
              </div>
              <div className={styles.sessionList}>
                {session.attempts.map((attempt, index) => (
                  <AttemptCard key={attempt.id} attempt={attempt} style={staggerStyle(index)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Sheet open={compareOpen} onClose={() => setCompareOpen(false)} title="Compare against">
        <p className={styles.sheetIntro}>
          Pick any earlier session to measure today's best against — that's how you answer "am I
          better than I was a month ago?".
        </p>
        <div className={styles.sessionPicker}>
          <button
            type="button"
            className={`${styles.sessionOption} ${compareKey === null ? styles.sessionOptionActive : ''}`}
            onClick={() => {
              setCompareKey(null)
              setCompareOpen(false)
            }}
          >
            <span className={styles.sessionOptionTitle}>Last session</span>
            <span className={styles.sessionOptionMeta}>Whichever session came immediately before</span>
          </button>

          {sessions.slice(1).map((session) => (
            <button
              key={session.dateKey}
              type="button"
              className={`${styles.sessionOption} ${compareKey === session.dateKey ? styles.sessionOptionActive : ''}`}
              onClick={() => {
                setCompareKey(session.dateKey)
                setCompareOpen(false)
              }}
            >
              <span className={styles.sessionOptionTitle}>{formatSessionDay(session.dateKey)}</span>
              <span className={styles.sessionOptionMeta}>
                {session.attempts.length} attempt{session.attempts.length === 1 ? '' : 's'} · best{' '}
                {Math.round(toDisplaySpeed(session.bestSpeedMph, unit))} {unitLabel(unit)}
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}
