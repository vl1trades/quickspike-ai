import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { useProfile } from '../lib/ProfileContext'
import { listLeaderboard, reportEntry, type LeaderboardEntry } from '../api/leaderboard'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { ATTEMPT_TYPES, ATTEMPT_TYPE_LABEL, type AttemptType } from '../lib/attemptTypes'
import {
  AGE_BRACKET_LABEL,
  LEADERBOARD_SCOPES,
  SCOPE_LABEL,
  SCOPE_PROFILE_FIELD,
  type AgeBracket,
  type Gender,
  type LeaderboardScope,
} from '../lib/profileTypes'
import { supabase } from '../lib/supabaseClient'
import { ChipRow, EmptyState, Pill, Skeleton, Button } from '../components/Primitives'
import { Sheet } from '../components/Sheet'
import { staggerStyle } from '../components/PageTransition'
import styles from './Leaderboard.module.css'

const TYPE_OPTIONS = ATTEMPT_TYPES.map((value) => ({ value, label: ATTEMPT_TYPE_LABEL[value] }))

const AGE_OPTIONS: { value: AgeBracket; label: string }[] = (
  ['youth', 'high_school', 'adult'] as AgeBracket[]
).map((value) => ({ value, label: AGE_BRACKET_LABEL[value] }))

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'unspecified', label: 'All genders' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
]

const REPORT_REASONS = [
  'Speed looks impossible for this player',
  'The clip does not show the attempt',
  'Duplicate or re-uploaded attempt',
  'Something else',
]

export function Leaderboard() {
  const { user } = useAuth()
  const { profile } = useProfile()
  const { unit } = useSpeedUnit()

  const [scope, setScope] = useState<LeaderboardScope>('global')
  const [attemptType, setAttemptType] = useState<AttemptType>('spike')
  const [ageBracket, setAgeBracket] = useState<AgeBracket>(profile.age_bracket)
  const [gender, setGender] = useState<Gender>(profile.gender)

  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openClipFor, setOpenClipFor] = useState<LeaderboardEntry | null>(null)
  const [reportFor, setReportFor] = useState<LeaderboardEntry | null>(null)
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0])
  const [reportBusy, setReportBusy] = useState(false)
  const [reportNote, setReportNote] = useState<string | null>(null)

  // A scope the user has no profile field for has nothing to rank against, so
  // it's shown disabled with an explanation rather than silently returning an
  // empty board (PRD §7.3: a new user should land on a populated board, not a
  // dead one).
  const scopeOptions = useMemo(
    () =>
      LEADERBOARD_SCOPES.map((value) => {
        const field = SCOPE_PROFILE_FIELD[value]
        const missing = field !== null && !profile[field]
        return {
          value,
          label: SCOPE_LABEL[value],
          disabled: missing,
          hint: missing ? `Add your ${field} in Profile to use this board` : undefined,
        }
      }),
    [profile],
  )

  const scopeKey = useMemo(() => {
    const field = SCOPE_PROFILE_FIELD[scope]
    return field === null ? null : profile[field]
  }, [scope, profile])

  const load = useCallback(() => {
    setEntries(null)
    setError(null)
    listLeaderboard({ scope, scopeKey, attemptType, ageBracket, gender })
      .then(setEntries)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the leaderboard'))
  }, [scope, scopeKey, attemptType, ageBracket, gender])

  useEffect(load, [load])

  const handleReport = async () => {
    if (!reportFor) return
    setReportBusy(true)
    setReportNote(null)
    try {
      await reportEntry(reportFor.id, reportReason)
      setReportNote('Reported. The entry is pulled from ranking until a human reviews it.')
      setReportFor(null)
      load()
    } catch (err) {
      setReportNote(err instanceof Error ? err.message : 'Could not submit that report')
    } finally {
      setReportBusy(false)
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Leaderboard</h1>
          <p className={styles.subtitle}>
            Ranked by peak speed, segmented so a beginner is never ranked against adult-elite
            numbers.
          </p>
        </div>
        <Pill tone="gold">Beta</Pill>
      </header>

      <ChipRow options={scopeOptions} value={scope} onChange={setScope} label="Leaderboard scope" />

      {scope !== 'global' && scopeKey && (
        <p className={styles.scopeNote}>
          Showing <strong>{scopeKey}</strong>
        </p>
      )}
      {scope === 'friends' && (
        <p className={styles.scopeNote}>People you've added as friends, plus you.</p>
      )}

      <div className={styles.filters}>
        <ChipRow
          options={TYPE_OPTIONS}
          value={attemptType}
          onChange={setAttemptType}
          label="Attempt type"
        />
        <div className={styles.selectRow}>
          <select
            className={styles.select}
            value={ageBracket}
            onChange={(e) => setAgeBracket(e.target.value as AgeBracket)}
            aria-label="Age bracket"
          >
            {AGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            className={styles.select}
            value={gender}
            onChange={(e) => setGender(e.target.value as Gender)}
            aria-label="Gender bracket"
          >
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {reportNote && <p className={styles.note}>{reportNote}</p>}
      {error && <p className={styles.error}>{error}</p>}

      {!error && entries === null && (
        <div className={styles.list}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={62} radius={16} />
          ))}
        </div>
      )}

      {entries !== null && entries.length === 0 && (
        <EmptyState
          title="Nothing ranked here yet"
          body={
            scope === 'global'
              ? 'Be the first to put a number on this board.'
              : `No ranked attempts in your ${SCOPE_LABEL[scope].toLowerCase()} board yet. The global board is always populated.`
          }
          action={
            scope !== 'global' ? (
              <Button variant="secondary" onClick={() => setScope('global')}>
                Show global instead
              </Button>
            ) : undefined
          }
        />
      )}

      {entries !== null && entries.length > 0 && (
        <ul className={styles.list}>
          {entries.map((entry, index) => {
            const isOwn = entry.userId === user?.id
            return (
              <li
                key={entry.id}
                className={`${styles.row} ${isOwn ? styles.own : ''} ${entry.rank <= 3 ? styles.podium : ''}`}
                style={staggerStyle(index)}
              >
                <span className={`${styles.rank} ${entry.rank <= 3 ? styles[`rank${entry.rank}`] : ''}`}>
                  {entry.rank}
                </span>

                <span className={styles.identity}>
                  <span className={styles.name}>
                    {entry.displayName}
                    {isOwn && <span className={styles.youTag}>You</span>}
                  </span>
                  <span className={styles.meta}>
                    {entry.school || entry.club || entry.city || 'No club listed'}
                  </span>
                </span>

                <span className={styles.right}>
                  <span className={styles.speed}>
                    {Math.round(toDisplaySpeed(entry.estimatedSpeedMph, unit))}
                    <span className={styles.speedUnit}>{unitLabel(unit)}</span>
                  </span>
                  <span className={styles.badges}>
                    {/* PRD §7.3 integrity requirement. Today nothing is ever
                        promoted to 'verified' (see submit-attempt), so this
                        reads honestly as unverified rather than implying a
                        check that hasn't happened. */}
                    {entry.verificationStatus === 'verified' ? (
                      <span className={styles.verified}>✓ Verified</span>
                    ) : (
                      <span className={styles.unverified}>Unverified</span>
                    )}
                  </span>
                </span>

                <span className={styles.rowActions}>
                  {/* §7.3 acceptance criterion: every entry links back to the
                      clip behind it. */}
                  <button
                    type="button"
                    className={styles.rowAction}
                    onClick={() => setOpenClipFor(entry)}
                    aria-label={`Watch ${entry.displayName}'s clip`}
                  >
                    ▶
                  </button>
                  {!isOwn && (
                    <button
                      type="button"
                      className={styles.rowAction}
                      onClick={() => {
                        setReportFor(entry)
                        setReportReason(REPORT_REASONS[0])
                      }}
                      aria-label={`Report ${entry.displayName}'s entry`}
                    >
                      ⚑
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      <p className={styles.footNote}>
        Speeds are training-grade video estimates, not certified measurements, and accuracy is still
        being validated. Treat this as a fun comparison.
      </p>

      <Sheet
        open={openClipFor !== null}
        onClose={() => setOpenClipFor(null)}
        title={openClipFor ? `${openClipFor.displayName}'s attempt` : 'Clip'}
      >
        {openClipFor && <ClipEntry entry={openClipFor} />}
      </Sheet>

      <Sheet open={reportFor !== null} onClose={() => setReportFor(null)} title="Report this entry">
        <p className={styles.reportIntro}>
          Reports go to a human reviewer. The entry drops out of ranking while it's reviewed, so
          please only report something you genuinely think is wrong.
        </p>
        <div className={styles.reasonList}>
          {REPORT_REASONS.map((reason) => (
            <label key={reason} className={styles.reason}>
              <input
                type="radio"
                name="report-reason"
                checked={reportReason === reason}
                onChange={() => setReportReason(reason)}
              />
              {reason}
            </label>
          ))}
        </div>
        <Button full variant="danger" onClick={handleReport} disabled={reportBusy}>
          {reportBusy ? 'Submitting…' : 'Submit report'}
        </Button>
      </Sheet>
    </div>
  )
}

// Reading another user's clip goes through the same signed-URL path as your
// own; storage RLS is what decides whether it resolves. If it doesn't, the
// player surfaces that rather than this screen pretending the clip is missing.
function ClipEntry({ entry }: { entry: LeaderboardEntry }) {
  const { unit } = useSpeedUnit()
  return (
    <div className={styles.clipSheet}>
      <div className={styles.clipHead}>
        <span className={styles.clipSpeed}>
          {Math.round(toDisplaySpeed(entry.estimatedSpeedMph, unit))} {unitLabel(unit)}
        </span>
        <span className={styles.clipType}>{ATTEMPT_TYPE_LABEL[entry.attemptType]}</span>
      </div>
      <LeaderboardClip attemptId={entry.attemptId} />
    </div>
  )
}

// The leaderboard row carries an attempt id, not a storage path — the path
// lives on the attempts row, which RLS won't hand over for another user. The
// share-card function is the sanctioned way to get a viewer a scoped URL, so
// clip playback for someone else's entry goes through it.
function LeaderboardClip({ attemptId }: { attemptId: string }) {
  const [clipUrl, setClipUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase.functions
      .invoke<{ clipUrl: string }>('generate-share-card', { body: { attemptId } })
      .then(({ data, error: fnError }) => {
        if (cancelled) return
        if (fnError || !data?.clipUrl) setError('That clip is not available right now.')
        else setClipUrl(data.clipUrl)
      })
    return () => {
      cancelled = true
    }
  }, [attemptId])

  if (error) return <p className={styles.error}>{error}</p>
  if (!clipUrl) return <Skeleton height={200} radius={16} />
  return <video className={styles.clipVideo} src={clipUrl} controls playsInline preload="metadata" />
}
