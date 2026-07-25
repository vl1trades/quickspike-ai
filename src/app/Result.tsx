import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getAttempt, type Attempt } from '../api/attempts'
import { supabase } from '../lib/supabaseClient'
import { SpeedCard, exportSpeedCardBlob } from '../components/SpeedCard'
import { UnitToggle } from '../components/UnitToggle'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { formatSpeed } from '../lib/units'
import type { DetectionDiagnostics } from '../inference/ballDetector'
import type { PeakWindowStats } from '../inference/speedCalc'

export function Result() {
  const { attemptId } = useParams<{ attemptId: string }>()
  // Only present right after Record.tsx navigates here from a fresh submit
  // (see the navigate() call there) — a phone-friendly stand-in for reading
  // the [QuickSpike] detection diagnostics console log without a devtools
  // cable. Absent on any other way of reaching this screen (reload, Progress
  // list, a shared link), which is fine — it's a debug aid for the M0 open
  // question in docs/HANDOFF.md, not a permanent feature.
  const locationState = useLocation().state as
    | { diagnostics?: DetectionDiagnostics; peakWindowStats?: PeakWindowStats }
    | null
  const diagnostics = locationState?.diagnostics
  const peakWindowStats = locationState?.peakWindowStats
  const { unit } = useSpeedUnit()
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [shareNote, setShareNote] = useState<string | null>(null)

  useEffect(() => {
    if (!attemptId) return
    getAttempt(attemptId)
      .then(setAttempt)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load attempt'))
  }, [attemptId])

  const handleShare = async () => {
    if (!attempt) return
    setSharing(true)
    setShareNote(null)
    try {
      const imageBlob = await exportSpeedCardBlob({
        speedMph: attempt.estimated_speed_mph,
        attemptType: attempt.attempt_type,
        isPr: attempt.is_pr,
        unit,
      })
      // Clip link is a 10-minute signed URL (see generate-share-card) — fine
      // for sharing to a chat right now, not durable enough for a social
      // caption someone opens later. That's a follow-up, not fixed here.
      const { data } = await supabase.functions.invoke<{ clipUrl: string }>('generate-share-card', {
        body: { attemptId: attempt.id },
      })

      const shareText = `${formatSpeed(attempt.estimated_speed_mph, unit)} ${attempt.attempt_type} on QuickSpike${data?.clipUrl ? ` — clip: ${data.clipUrl}` : ''}`

      if (imageBlob && navigator.canShare?.({ files: [new File([imageBlob], 'speedcard.png', { type: 'image/png' })] })) {
        await navigator.share({
          text: shareText,
          files: [new File([imageBlob], 'speedcard.png', { type: 'image/png' })],
        })
      } else if (navigator.share) {
        await navigator.share({ text: shareText })
      } else {
        await navigator.clipboard.writeText(shareText)
        setShareNote('Share text copied to clipboard.')
      }
    } catch (err) {
      setShareNote(err instanceof Error ? err.message : 'Could not share')
    } finally {
      setSharing(false)
    }
  }

  if (error) return <p style={{ color: 'crimson' }}>{error}</p>
  if (!attempt) return <p>Loading…</p>

  return (
    <div style={{ maxWidth: 420, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif', textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
        <UnitToggle />
      </div>

      {attempt.is_pr && <h2 style={{ color: '#f59e0b' }}>New Personal Record!</h2>}

      <SpeedCard
        data={{
          speedMph: attempt.estimated_speed_mph,
          attemptType: attempt.attempt_type,
          isPr: attempt.is_pr,
          unit,
        }}
      />

      <p>
        Confidence: <strong>{attempt.confidence_level}</strong>
        {attempt.confidence_level === 'low' && (
          <span style={{ color: '#b45309' }}> — recorded below the high-confidence frame-rate floor</span>
        )}
      </p>

      <button onClick={handleShare} disabled={sharing}>
        {sharing ? 'Preparing…' : 'Share'}
      </button>
      {shareNote && <p>{shareNote}</p>}

      {diagnostics && (
        <div
          style={{
            marginTop: 16,
            padding: '8px 10px',
            background: '#f6f7f9',
            borderRadius: 6,
            fontSize: 13,
            color: '#555',
            textAlign: 'left',
          }}
        >
          <strong>Debug diagnostics</strong> (this swing only)
          <div>Frames scanned: {diagnostics.framesScanned}</div>
          <div>Detections found: {diagnostics.detectionsFound}</div>
          <div>Max confidence seen: {diagnostics.maxConfidenceSeen.toFixed(2)}</div>
          <div>
            Clip timeline: {Math.round(diagnostics.timing.timelineFrameRate)}fps
            {diagnostics.timing.measuredTimelineFrameRate === null ? ' (assumed)' : ' (measured)'}, filmed at{' '}
            {diagnostics.timing.captureFrameRate}fps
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
        </div>
      )}

      <p style={{ marginTop: 24, display: 'flex', gap: 16, justifyContent: 'center' }}>
        <Link to="/record">Record another</Link>
        <Link to="/progress">View progress</Link>
      </p>
    </div>
  )
}
