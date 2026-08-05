import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../lib/AuthContext'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { ATTEMPT_TYPE_LABEL, type AttemptType, type ConfidenceLevel } from '../lib/attemptTypes'
import { speedRangeMph } from '../lib/confidence'
import { CountUp } from '../components/CountUp'
import { Button, Skeleton } from '../components/Primitives'
import { UnitToggle } from '../components/UnitToggle'
import styles from './Challenge.module.css'

// The public landing page for a challenge link (PRD §7.5 / §10 mechanic #3).
//
// Deliberately outside RequireAuth: the entire point is that it opens for
// someone who doesn't have an account, sees a number, and wants to beat it.
// Because attempts are RLS-restricted to their owner, the data comes from the
// get-challenge Edge Function, which uses the service role to return only the
// handful of public-safe fields below — never the clip path, the user id, or
// anything else on the row.

interface ChallengePayload {
  displayName: string
  attemptType: AttemptType
  estimatedSpeedMph: number
  confidenceLevel: ConfidenceLevel
  isPr: boolean
  createdAt: string
}

export function Challenge() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const { user } = useAuth()
  const { unit } = useSpeedUnit()
  const [challenge, setChallenge] = useState<ChallengePayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!attemptId) return
    supabase.functions
      .invoke<ChallengePayload>('get-challenge', { body: { attemptId } })
      .then(({ data, error: fnError }) => {
        if (fnError || !data) setError('That challenge link is no longer valid.')
        else setChallenge(data)
      })
      .catch(() => setError('That challenge link is no longer valid.'))
  }, [attemptId])

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <span className={styles.wordmark}>
          Quick<span className={styles.wordmarkAccent}>Spike</span>
        </span>
        <UnitToggle />
      </header>

      <main className={styles.main}>
        {error && (
          <div className={styles.card}>
            <h1 className={styles.errorTitle}>Link expired</h1>
            <p className={styles.body}>{error}</p>
            <Link to={user ? '/home' : '/signup'}>
              <Button>{user ? 'Go to QuickSpike' : 'Create an account'}</Button>
            </Link>
          </div>
        )}

        {!error && !challenge && (
          <div className={styles.card}>
            <Skeleton height={30} width="60%" radius={8} />
            <Skeleton height={90} radius={16} />
            <Skeleton height={44} radius={12} />
          </div>
        )}

        {challenge && <ChallengeCard challenge={challenge} unit={unit} signedIn={Boolean(user)} />}
      </main>

      <footer className={styles.foot}>
        Speeds are training-grade estimates from video, not certified radar measurements.
      </footer>
    </div>
  )
}

function ChallengeCard({
  challenge,
  unit,
  signedIn,
}: {
  challenge: ChallengePayload
  unit: 'mph' | 'kmh'
  signedIn: boolean
}) {
  const range = speedRangeMph(challenge.estimatedSpeedMph, challenge.confidenceLevel)
  const shot = ATTEMPT_TYPE_LABEL[challenge.attemptType].toLowerCase()

  return (
    <div className={styles.card}>
      <div className={styles.glow} aria-hidden="true" />

      <p className={styles.kicker}>{challenge.displayName} challenged you</p>
      <h1 className={styles.headline}>Beat this {shot}</h1>

      {range ? (
        <div className={styles.rangeValue}>
          <CountUp value={toDisplaySpeed(range.lowMph, unit)} className={styles.rangeNumber} />
          <span className={styles.dash}>–</span>
          <CountUp value={toDisplaySpeed(range.highMph, unit)} className={styles.rangeNumber} />
          <span className={styles.unit}>{unitLabel(unit)}</span>
        </div>
      ) : (
        <div className={styles.value}>
          <CountUp
            value={toDisplaySpeed(challenge.estimatedSpeedMph, unit)}
            className={styles.number}
          />
          <span className={styles.unit}>{unitLabel(unit)}</span>
        </div>
      )}

      {challenge.isPr && <p className={styles.prTag}>★ Their personal record</p>}

      <p className={styles.body}>
        Record your own {shot} with any phone camera. QuickSpike tracks the ball and estimates the
        speed on-device — no radar gun, no wearables.
      </p>

      <Link to={signedIn ? '/record' : '/signup'} className={styles.ctaWrap}>
        <Button full>{signedIn ? 'Take the challenge' : 'Try it free'}</Button>
      </Link>

      {!signedIn && (
        <p className={styles.signInNote}>
          Already have an account? <Link to="/signin">Sign in</Link>
        </p>
      )}
    </div>
  )
}
