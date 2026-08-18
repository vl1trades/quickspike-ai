import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getAttempt, type Attempt } from '../api/attempts'
import { listLeaderboard } from '../api/leaderboard'
import { supabase } from '../lib/supabaseClient'
import { useProfile } from '../lib/ProfileContext'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { toDisplaySpeed, unitLabel } from '../lib/units'
import { ATTEMPT_TYPE_LABEL } from '../lib/attemptTypes'
import { confidenceExplanation, speedRangeMph } from '../lib/confidence'
import { compareToPro } from '../lib/benchmarks'
import { percentileRank } from '../lib/progressStats'
import { challengeMessage, challengeUrl, resultShareMessage } from '../lib/challenge'
import { SpeedCard, exportSpeedCardBlob } from '../components/SpeedCard'
import { ClipPlayer } from '../components/ClipPlayer'
import { PrCelebration } from '../components/PrCelebration'
import { CountUp } from '../components/CountUp'
import { Sheet } from '../components/Sheet'
import { Button, Card, Pill, ProgressBar, Skeleton } from '../components/Primitives'
import type { DetectionDiagnostics, EstimatorComparison } from '../inference/ballDetector'
import type { PeakWindowStats } from '../inference/speedCalc'
import styles from './Result.module.css'

export function Result() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const navigate = useNavigate()
  const { profile } = useProfile()
  // Only present right after Record.tsx navigates here from a fresh submit
  // (see the navigate() call there) — a phone-friendly stand-in for reading
  // the [QuickSpike] detection diagnostics console log without a devtools
  // cable. Absent on any other way of reaching this screen (reload, Progress
  // list, a shared link), which is fine — it's a debug aid for the M0 open
  // question in docs/HANDOFF.md, not a permanent feature.
  const locationState = useLocation().state as
    | {
        diagnostics?: DetectionDiagnostics
        peakWindowStats?: PeakWindowStats
        comparison?: EstimatorComparison
        fresh?: boolean
      }
    | null
  const diagnostics = locationState?.diagnostics
  const peakWindowStats = locationState?.peakWindowStats
  const comparison = locationState?.comparison
  // The celebration only fires on a fresh submit. Re-opening an old PR from
  // the history list shouldn't throw confetti every time.
  const isFreshSubmit = locationState?.fresh === true

  const { unit } = useSpeedUnit()
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [shareNote, setShareNote] = useState<string | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [showClip, setShowClip] = useState(false)
  const [percentile, setPercentile] = useState<number | null>(null)

  useEffect(() => {
    if (!attemptId) return
    getAttempt(attemptId)
      .then(setAttempt)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load attempt'))
  }, [attemptId])

  // Percentile against the user's own fairness bracket, for the share card
  // (PRD §10 #1). Best-effort: an empty or unreachable leaderboard just means
  // no percentile line rather than a broken screen.
  useEffect(() => {
    if (!attempt) return
    listLeaderboard({
      scope: 'global',
      attemptType: attempt.attempt_type,
      ageBracket: profile.age_bracket,
      gender: profile.gender,
    })
      .then((entries) => {
        setPercentile(
          percentileRank(
            attempt.estimated_speed_mph,
            entries.map((entry) => entry.estimatedSpeedMph),
          ),
        )
      })
      .catch(() => setPercentile(null))
  }, [attempt, profile.age_bracket, profile.gender])

  const range = useMemo(
    () => (attempt ? speedRangeMph(attempt.estimated_speed_mph, attempt.confidence_level) : null),
    [attempt],
  )
  const pro = useMemo(
    () =>
      attempt ? compareToPro(attempt.estimated_speed_mph, attempt.attempt_type, profile.gender) : null,
    [attempt, profile.gender],
  )

  const shareCardData = attempt && {
    speedMph: attempt.estimated_speed_mph,
    attemptType: attempt.attempt_type,
    isPr: attempt.is_pr,
    unit,
    percentile,
    displayName: profile.display_name,
    // Passed so a low-confidence attempt shares as a range too — the image
    // must not claim more precision than the screen it came from.
    confidenceLevel: attempt.confidence_level,
  }

  const handleShare = async (mode: 'result' | 'challenge') => {
    if (!attempt || !shareCardData) return
    setSharing(true)
    setShareNote(null)
    try {
      const imageBlob = await exportSpeedCardBlob(shareCardData)

      // The challenge link is the app's own public route; the clip link is a
      // short-lived signed URL from generate-share-card. The former is what
      // makes the invite loop work (PRD §7.5), so it's what gets shared.
      const url = challengeUrl(window.location.origin, attempt.id)
      const text =
        mode === 'challenge'
          ? challengeMessage(attempt.estimated_speed_mph, attempt.attempt_type, unit, { url })
          : resultShareMessage(attempt.estimated_speed_mph, attempt.attempt_type, unit, {
              isPr: attempt.is_pr,
              url,
            })

      const file = imageBlob ? new File([imageBlob], 'quickspike.png', { type: 'image/png' }) : null

      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ text, files: [file] })
      } else if (navigator.share) {
        await navigator.share({ text })
      } else {
        await navigator.clipboard.writeText(text)
        setShareNote('Copied to clipboard.')
      }
      setShareOpen(false)
    } catch (err) {
      // A user dismissing the native share sheet throws AbortError; that's a
      // cancellation, not a failure worth showing as an error.
      if (err instanceof Error && err.name === 'AbortError') return
      setShareNote(err instanceof Error ? err.message : 'Could not share')
    } finally {
      setSharing(false)
    }
  }

  const handleCopyChallenge = async () => {
    if (!attempt) return
    const url = challengeUrl(window.location.origin, attempt.id)
    await navigator.clipboard.writeText(
      challengeMessage(attempt.estimated_speed_mph, attempt.attempt_type, unit, { url }),
    )
    setShareNote('Challenge link copied.')
    setShareOpen(false)
  }

  const handleDownloadClip = async () => {
    if (!attempt) return
    setShareNote(null)
    try {
      const { data } = await supabase.functions.invoke<{ clipUrl: string }>('generate-share-card', {
        body: { attemptId: attempt.id },
      })
      if (data?.clipUrl) window.open(data.clipUrl, '_blank', 'noopener')
      else setShareNote('Clip link is unavailable right now.')
    } catch (err) {
      setShareNote(err instanceof Error ? err.message : 'Could not fetch the clip link')
    }
  }

  if (error) {
    return (
      <Card>
        <p className={styles.errorText}>{error}</p>
        <Button onClick={() => navigate('/home')}>Back home</Button>
      </Card>
    )
  }

  if (!attempt) {
    return (
      <div className={styles.loading}>
        <Skeleton height={230} radius={28} />
        <Skeleton height={80} radius={20} />
        <Skeleton height={54} radius={14} />
      </div>
    )
  }

  const speed = toDisplaySpeed(attempt.estimated_speed_mph, unit)

  return (
    <div className={styles.page}>
      {/* ---------- the reveal ---------- */}
      <section className={`${styles.hero} ${attempt.is_pr ? styles.heroPr : ''}`}>
        <PrCelebration active={isFreshSubmit && attempt.is_pr} />
        <div className={styles.heroGlow} aria-hidden="true" />

        <div className={styles.heroTop}>
          <Pill tone="neutral">{ATTEMPT_TYPE_LABEL[attempt.attempt_type]}</Pill>
          {attempt.is_pr && <Pill tone="hot">★ Personal record</Pill>}
        </div>

        {range ? (
          // A low-confidence reading leads with the range, not a point value
          // wearing a warning label (PRD §7.1).
          <div className={styles.rangeValue}>
            <CountUp value={toDisplaySpeed(range.lowMph, unit)} className={styles.rangeNumber} />
            <span className={styles.rangeDash}>–</span>
            <CountUp value={toDisplaySpeed(range.highMph, unit)} className={styles.rangeNumber} />
            <span className={styles.heroUnit}>{unitLabel(unit)}</span>
          </div>
        ) : (
          <div className={styles.heroValue}>
            <CountUp value={speed} className={styles.heroNumber} />
            <span className={styles.heroUnit}>{unitLabel(unit)}</span>
          </div>
        )}

        <p className={styles.confidence}>
          {attempt.confidence_level === 'high' ? (
            <span className={styles.confidenceGood}>● High confidence</span>
          ) : (
            <span className={styles.confidenceLow}>● Estimated range</span>
          )}
          <span className={styles.confidenceDetail}>
            {confidenceExplanation(attempt.confidence_level, attempt.device_frame_rate)}
          </span>
        </p>

        {/* PRD §7.1 acceptance criterion: the UI must never present the
            estimate as an official or certified measurement. */}
        <p className={styles.disclaimer}>
          Training-grade estimate from video — not a certified radar measurement.
        </p>
      </section>

      {/* ---------- context ---------- */}
      {pro && (
        <Card className={styles.proCard}>
          <div className={styles.proHead}>
            <span className={styles.proLabel}>vs. elite play</span>
            <span className={pro.beatsPro ? styles.proPercentHot : styles.proPercent}>
              {pro.percent}%
            </span>
          </div>
          <ProgressBar value={Math.min(1, pro.percent / 100)} tone={pro.beatsPro ? 'gold' : 'accent'} />
          <p className={styles.proText}>
            Roughly {pro.label.toLowerCase()}. Reference figures are approximate, not measured.
          </p>
          {percentile !== null && (
            <p className={styles.percentile}>
              Faster than {percentile}% of ranked attempts in your bracket.
            </p>
          )}
        </Card>
      )}

      {/* ---------- share ---------- */}
      <div className={styles.actions}>
        <Button full onClick={() => setShareOpen(true)} icon={<ShareGlyph />}>
          Share
        </Button>
        <Button variant="secondary" full onClick={() => setShowClip((current) => !current)}>
          {showClip ? 'Hide clip' : 'Watch clip'}
        </Button>
      </div>
      {shareNote && <p className={styles.shareNote}>{shareNote}</p>}

      {/* PRD §7.1: the source clip is saved so the user can review it
          alongside the number. Mounted only on demand — a signed URL and a
          video decode are both wasted work if nobody opens it. */}
      {showClip && (
        <div className={styles.clipWrap}>
          <ClipPlayer videoPath={attempt.video_path} />
        </div>
      )}

      <details className={styles.cardPreview}>
        <summary className={styles.cardPreviewSummary}>Preview the share card</summary>
        {shareCardData && <SpeedCard data={shareCardData} />}
      </details>

      {/* ---------- diagnostics (fresh submits only) ---------- */}
      {diagnostics && (
        <details className={styles.diagnostics}>
          <summary className={styles.diagnosticsSummary}>Debug diagnostics (this swing only)</summary>
          <div className={styles.diagnosticsBody}>
            <div>Frames scanned: {diagnostics.framesScanned}</div>
            <div>Detections found: {diagnostics.detectionsFound}</div>
            <div>Max confidence seen: {diagnostics.maxConfidenceSeen.toFixed(2)}</div>
            <div>
              Clip timeline: {Math.round(diagnostics.timing.timelineFrameRate)}fps
              {diagnostics.timing.measuredTimelineFrameRate === null ? ' (assumed)' : ' (measured)'},
              filmed at {diagnostics.timing.captureFrameRate}fps
            </div>
            {peakWindowStats && (
              <div>
                Peak windows: {peakWindowStats.totalWindows} total,{' '}
                {peakWindowStats.rejectedAsImplausible} rejected as physically impossible — spread{' '}
                {Math.round(peakWindowStats.minMetersPerSecond * 3.6)}–
                {Math.round(peakWindowStats.maxMetersPerSecond * 3.6)} km/h (median{' '}
                {Math.round(peakWindowStats.medianMetersPerSecond * 3.6)})
              </div>
            )}

            {/* 2D vs 3D on the identical track. The submitted speed is the
                one marked "used"; the other is here only so the two can be
                compared on real footage — see EstimatorComparison. */}
            {comparison && (
              <>
                <div className={styles.diagnosticsRule} />
                <div>
                  {comparison.primaryMethod.toUpperCase()} (used):{' '}
                  {Math.round(attempt.estimated_speed_mph * 1.609)} km/h
                </div>
                {comparison.alternate && comparison.alternateMethod && (
                  <div>
                    {comparison.alternateMethod.toUpperCase()} (not used):{' '}
                    {Math.round(comparison.alternate.speedMph * 1.609)} km/h
                    {' — '}
                    {formatDelta(comparison.alternate.speedMph, attempt.estimated_speed_mph)}
                  </div>
                )}
                {/* First thing to read on a drop test: compare
                    "vertical" against the tape measure. A track covering a
                    fraction of the real drop means the fast phase near the
                    floor was never seen at all. */}
                {comparison.extent && (
                  <div>
                    Tracked: {comparison.extent.sightingCount} sightings over{' '}
                    {comparison.extent.spanSeconds.toFixed(2)}s — vertical{' '}
                    {comparison.extent.verticalMeters.toFixed(2)}m, horizontal{' '}
                    {comparison.extent.horizontalMeters.toFixed(2)}m, path{' '}
                    {comparison.extent.pathLengthMeters.toFixed(2)}m
                  </div>
                )}
                {comparison.depth && (
                  <>
                    <div>
                      Depth: {comparison.depth.minDepthMeters.toFixed(2)}–
                      {comparison.depth.maxDepthMeters.toFixed(2)}m (median{' '}
                      {comparison.depth.medianDepthMeters.toFixed(2)}m), spread{' '}
                      {Math.round(comparison.depth.relativeDepthSpread * 100)}%
                    </div>
                    {/* The number that settles it. Filmed side-on, true depth
                        motion is ~0, so anything large here is noise being
                        folded into the reported speed. */}
                    <div>
                      Depth share of velocity:{' '}
                      {Math.round(comparison.depth.depthVelocityShare * 100)}%
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </details>
      )}

      <div className={styles.links}>
        <Link to="/record" className={styles.link}>
          Record another
        </Link>
        <Link to="/progress" className={styles.link}>
          View progress
        </Link>
      </div>

      <Sheet open={shareOpen} onClose={() => setShareOpen(false)} title="Share this attempt">
        <div className={styles.shareOptions}>
          <button type="button" className={styles.shareOption} onClick={() => handleShare('challenge')} disabled={sharing}>
            <span className={styles.shareOptionTitle}>Challenge a friend</span>
            <span className={styles.shareOptionBody}>
              "Beat my {Math.round(speed)} {unitLabel(unit)}{' '}
              {ATTEMPT_TYPE_LABEL[attempt.attempt_type].toLowerCase()}" — with a link that opens the
              result for anyone.
            </span>
          </button>

          <button type="button" className={styles.shareOption} onClick={() => handleShare('result')} disabled={sharing}>
            <span className={styles.shareOptionTitle}>Share the speed card</span>
            <span className={styles.shareOptionBody}>
              Posts the generated image with your number{attempt.is_pr ? ' and PR badge' : ''}.
            </span>
          </button>

          <button type="button" className={styles.shareOption} onClick={handleCopyChallenge} disabled={sharing}>
            <span className={styles.shareOptionTitle}>Copy challenge link</span>
            <span className={styles.shareOptionBody}>Paste it into any chat yourself.</span>
          </button>

          <button type="button" className={styles.shareOption} onClick={handleDownloadClip} disabled={sharing}>
            <span className={styles.shareOptionTitle}>Open the raw clip</span>
            <span className={styles.shareOptionBody}>
              A 10-minute signed link to the original video — long enough to save it, short enough
              not to leak.
            </span>
          </button>
        </div>
      </Sheet>
    </div>
  )
}

// Signed percentage difference of the unused estimator against the used one,
// so a run of tests can be scanned for "does 2D read consistently lower/higher"
// without doing the arithmetic by hand on a gym floor.
function formatDelta(alternateMph: number, primaryMph: number): string {
  if (primaryMph === 0) return 'n/a'
  const percent = Math.round(((alternateMph - primaryMph) / primaryMph) * 100)
  return `${percent >= 0 ? '+' : ''}${percent}% vs used`
}

function ShareGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M12 16V4M8 8l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" strokeLinecap="round" />
    </svg>
  )
}
