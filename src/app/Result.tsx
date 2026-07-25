import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getAttempt, type Attempt } from '../api/attempts'
import { supabase } from '../lib/supabaseClient'
import { SpeedCard, exportSpeedCardBlob } from '../components/SpeedCard'
import { UnitToggle } from '../components/UnitToggle'
import { useSpeedUnit } from '../lib/SpeedUnitContext'
import { formatSpeed } from '../lib/units'

export function Result() {
  const { attemptId } = useParams<{ attemptId: string }>()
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

      <p style={{ marginTop: 24, display: 'flex', gap: 16, justifyContent: 'center' }}>
        <Link to="/record">Record another</Link>
        <Link to="/progress">View progress</Link>
      </p>
    </div>
  )
}
