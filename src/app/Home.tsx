import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useProfile } from '../lib/ProfileContext'
import { useStats } from '../lib/StatsContext'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { ATTEMPT_TYPES, ATTEMPT_TYPE_LABEL, type AttemptType } from '../lib/attemptTypes'
import { latestVsPreviousSession } from '../lib/progressStats'
import { nextSpeedBadge, badgeDefinition } from '../lib/badges'
import { compareToPro } from '../lib/benchmarks'
import { CountUp } from '../components/CountUp'
import { AttemptCard } from '../components/AttemptCard'
import { BadgeTile } from '../components/BadgeTile'
import {
  Button,
  ChipRow,
  EmptyState,
  Pill,
  ProgressBar,
  SectionHeader,
  Skeleton,
} from '../components/Primitives'
import { staggerStyle } from '../components/PageTransition'
import styles from './Home.module.css'

// The hub screen. Everything here is a doorway into one of the PRD's V1
// loops — the current best (§7.2), the streak and next badge (§7.4), recent
// history (§7.2), and rank (§7.3) — with Record as the standing call to
// action, because the product only works if recording stays one tap away.

const TYPE_OPTIONS = ATTEMPT_TYPES.map((value) => ({
  value,
  label: ATTEMPT_TYPE_LABEL[value],
}))

export function Home() {
  const navigate = useNavigate()
  const { profile } = useProfile()
  const { attempts, badges, sessions, bestByType, streak, totalAttempts, prCount, loading, error } =
    useStats()
  const { unit } = useSpeedUnit()
  const [focusType, setFocusType] = useState<AttemptType>('spike')

  const best = bestByType[focusType]
  const comparison = useMemo(() => latestVsPreviousSession(sessions), [sessions])
  const nextBadge = useMemo(() => nextSpeedBadge(focusType, best), [focusType, best])
  const proComparison = useMemo(
    () => (best === undefined ? null : compareToPro(best, focusType, profile.gender)),
    [best, focusType, profile.gender],
  )
  const recent = useMemo(() => (attempts ?? []).slice(0, 3), [attempts])

  // A badge row can only render keys the client catalog knows about. An
  // unknown key means the server awarded something this build predates — skip
  // it rather than rendering a blank tile.
  const recentBadges = useMemo(
    () =>
      badges.slice(0, 4).flatMap((earned) => {
        const definition = badgeDefinition(earned.badge_key)
        return definition ? [{ earned, definition }] : []
      }),
    [badges],
  )

  const firstName = profile.display_name.split(' ')[0]

  if (error) {
    return (
      <EmptyState
        title="Couldn't load your history"
        body={error}
        action={<Button onClick={() => window.location.reload()}>Try again</Button>}
      />
    )
  }

  if (loading) {
    return (
      <div className={styles.loading}>
        <Skeleton height={26} width="55%" radius={8} />
        <Skeleton height={196} radius={24} />
        <Skeleton height={78} radius={20} />
        <Skeleton height={104} radius={20} />
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.greeting}>
        <h1 className={styles.hello}>
          Hey, <span className={styles.name}>{firstName}</span>
        </h1>
        <p className={styles.sub}>
          {totalAttempts === 0
            ? 'Record your first swing to get a number on it.'
            : `${totalAttempts} attempt${totalAttempts === 1 ? '' : 's'} logged · ${prCount} personal record${prCount === 1 ? '' : 's'}`}
        </p>
      </div>

      <ChipRow
        options={TYPE_OPTIONS}
        value={focusType}
        onChange={setFocusType}
        label="Attempt type"
      />

      {/* --- hero: current best for the selected shot --- */}
      <section className={styles.hero}>
        <div className={styles.heroGlow} aria-hidden="true" />
        <div className={styles.heroHead}>
          <span className={styles.heroLabel}>{ATTEMPT_TYPE_LABEL[focusType]} personal best</span>
          {comparison && comparison.deltaMph !== 0 && (
            <Pill tone={comparison.deltaMph > 0 ? 'good' : 'neutral'}>
              {comparison.deltaMph > 0 ? '▲' : '▼'}{' '}
              {Math.abs(Math.round(toDisplaySpeed(comparison.deltaMph, unit)))} vs last session
            </Pill>
          )}
        </div>

        {best === undefined ? (
          <div className={styles.heroEmpty}>
            <span className={styles.heroDash}>—</span>
            <p className={styles.heroEmptyText}>
              No {ATTEMPT_TYPE_LABEL[focusType].toLowerCase()} recorded yet.
            </p>
          </div>
        ) : (
          <div className={styles.heroValue}>
            <CountUp value={toDisplaySpeed(best, unit)} className={styles.heroNumber} />
            <span className={styles.heroUnit}>{unitLabel(unit)}</span>
          </div>
        )}

        {/* PRD §10 mechanic #8 — an ego-relevant frame for an otherwise
            context-free number. Always hedged: these are reference points, not
            measurements (see lib/benchmarks). */}
        {proComparison && (
          <div className={styles.pro}>
            <div className={styles.proBar}>
              <ProgressBar
                value={Math.min(1, proComparison.percent / 100)}
                tone={proComparison.beatsPro ? 'gold' : 'accent'}
              />
            </div>
            <span className={styles.proLabel}>
              Roughly {proComparison.label.toLowerCase()}
            </span>
          </div>
        )}

        <Button full onClick={() => navigate('/record')} icon={<RecordGlyph />}>
          Record {ATTEMPT_TYPE_LABEL[focusType].toLowerCase()}
        </Button>
      </section>

      {/* --- streak + next milestone --- */}
      <div className={styles.dual}>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Streak</span>
          <span className={styles.tileValue}>
            {streak.currentDays}
            <span className={styles.tileUnit}>day{streak.currentDays === 1 ? '' : 's'}</span>
          </span>
          <span className={styles.tileMeta}>
            {streak.currentDays === 0
              ? 'Record today to start one'
              : streak.atRisk
                ? 'Record today to keep it'
                : `Longest: ${streak.longestDays}`}
          </span>
        </div>

        <div className={styles.tile}>
          <span className={styles.tileLabel}>Next badge</span>
          {nextBadge ? (
            <>
              <span className={styles.tileBadgeName}>{nextBadge.badge.name}</span>
              <ProgressBar value={nextBadge.progress} tone="gold" />
              <span className={styles.tileMeta}>{nextBadge.remainingLabel}</span>
            </>
          ) : (
            <>
              <span className={styles.tileBadgeName}>All unlocked</span>
              <span className={styles.tileMeta}>Every {ATTEMPT_TYPE_LABEL[focusType].toLowerCase()} milestone earned</span>
            </>
          )}
        </div>
      </div>

      {/* --- recent attempts --- */}
      <SectionHeader title="Recent" action="See all" actionHref="/progress" />
      {recent.length === 0 ? (
        <EmptyState
          title="Nothing recorded yet"
          body="Your attempts show up here with the speed, the confidence, and the clip behind each one."
          action={<Button onClick={() => navigate('/record')}>Record your first</Button>}
        />
      ) : (
        <div className={styles.feed}>
          {recent.map((attempt, index) => (
            <AttemptCard key={attempt.id} attempt={attempt} style={staggerStyle(index)} />
          ))}
        </div>
      )}

      {/* --- trophy case preview --- */}
      {recentBadges.length > 0 && (
        <>
          <SectionHeader title="Trophy case" action="See all" actionHref="/profile" />
          <div className={styles.badgeRow}>
            {recentBadges.map(({ earned, definition }, index) => (
              <BadgeTile
                key={earned.badge_key}
                badge={definition}
                unlocked
                unlockedAt={earned.unlocked_at}
                style={staggerStyle(index)}
              />
            ))}
          </div>
        </>
      )}

      <Link to="/leaderboard" className={styles.rankCta}>
        <div>
          <span className={styles.rankTitle}>See where you rank</span>
          <span className={styles.rankSub}>
            {profile.school || profile.club || 'Global'} · {ATTEMPT_TYPE_LABEL[focusType]}
          </span>
        </div>
        <span className={styles.rankArrow} aria-hidden="true">
          →
        </span>
      </Link>
    </div>
  )
}

function RecordGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
    </svg>
  )
}
