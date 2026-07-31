import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { getMyProfile, type AgeBracket, type Gender } from '../api/profiles'
import { listLeaderboard, type LeaderboardEntry } from '../api/leaderboard'
import type { AttemptType } from '../api/attempts'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import styles from './Leaderboard.module.css'

const TYPE_FILTERS: { value: AttemptType; label: string }[] = [
  { value: 'spike', label: 'Spike' },
  { value: 'serve', label: 'Serve' },
]

const AGE_BRACKETS: { value: AgeBracket; label: string }[] = [
  { value: 'youth', label: 'Youth' },
  { value: 'high_school', label: 'High school' },
  { value: 'adult', label: 'Adult' },
]

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'unspecified', label: 'All genders' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
]

export function Leaderboard() {
  const { user } = useAuth()
  const { unit } = useSpeedUnit()
  const [attemptType, setAttemptType] = useState<AttemptType>('spike')
  const [ageBracket, setAgeBracket] = useState<AgeBracket | null>(null)
  const [gender, setGender] = useState<Gender | null>(null)
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Default the filters to the signed-in user's own bracket once, then let
  // them change it freely — matches compute-leaderboard's fairness-segmented
  // ranking (PRD §7.3: never rank a beginner against adult-elite numbers).
  useEffect(() => {
    if (!user) return
    getMyProfile(user.id).then((profile) => {
      if (!profile) return
      setAgeBracket((current) => current ?? profile.age_bracket)
      setGender((current) => current ?? profile.gender)
    })
  }, [user])

  useEffect(() => {
    if (!ageBracket || !gender) return
    setEntries(null)
    setError(null)
    listLeaderboard({ attemptType, ageBracket, gender })
      .then(setEntries)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the leaderboard'))
  }, [attemptType, ageBracket, gender])

  const rows = useMemo(() => entries ?? [], [entries])

  return (
    <div>
      <div className={styles.header}>
        <h1>Leaderboard</h1>
        <span className={styles.beta}>● Beta · unverified</span>
      </div>
      <p className={styles.subtitle}>
        Ranked by peak speed. Accuracy is still being validated — see it as a fun comparison, not a
        certified number yet.
      </p>

      <div className={styles.pillRow}>
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            className={`${styles.pill} ${attemptType === f.value ? styles.active : ''}`}
            onClick={() => setAttemptType(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className={styles.selectRow}>
        <select
          className={styles.select}
          value={ageBracket ?? ''}
          onChange={(e) => setAgeBracket(e.target.value as AgeBracket)}
        >
          {AGE_BRACKETS.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </select>
        <select
          className={styles.select}
          value={gender ?? ''}
          onChange={(e) => setGender(e.target.value as Gender)}
        >
          {GENDERS.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </select>
      </div>

      {error && <p style={{ color: 'var(--critical)' }}>{error}</p>}

      {!error && entries === null && (
        <div className={styles.list}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      )}

      {entries !== null && rows.length === 0 && (
        <p className={styles.empty}>No ranked attempts in this bracket yet. Be the first.</p>
      )}

      {rows.length > 0 && (
        <ul className={styles.list}>
          {rows.map((entry) => (
            <li
              key={entry.id}
              className={`${styles.row} ${entry.userId === user?.id ? styles.own : ''} ${entry.rank === 1 ? styles.rowTop : ''}`}
            >
              <span className={styles.rank}>{entry.rank}</span>
              <span className={styles.identity}>
                <div className={styles.name}>{entry.displayName}</div>
                {(entry.school || entry.club) && (
                  <div className={styles.meta}>{entry.school || entry.club}</div>
                )}
              </span>
              <span className={styles.speed}>
                {Math.round(toDisplaySpeed(entry.estimatedSpeedMph, unit))}{' '}
                <span className={styles.speedUnit}>{unitLabel(unit)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
