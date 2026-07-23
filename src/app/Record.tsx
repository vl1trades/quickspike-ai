import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useCameraCapture } from '../capture/useCameraCapture'
import { loadClip, type LoadedClip } from '../capture/frameExtractor'
import { BallMarker } from '../components/BallMarker'
import { FramingGuide } from '../components/FramingGuide'
import { uploadClip } from '../api/storage'
import { submitAttempt, type AttemptType } from '../api/attempts'
import type { SpeedEstimate } from '../inference/speedCalc'

const ATTEMPT_TYPES: { value: AttemptType; label: string }[] = [
  { value: 'serve', label: 'Serve' },
  { value: 'spike', label: 'Spike / Attack' },
  { value: 'hit', label: 'Hit' },
]

export function Record() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const capture = useCameraCapture()

  const [guideAcknowledged, setGuideAcknowledged] = useState(false)
  const [attemptType, setAttemptType] = useState<AttemptType>('serve')
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null)
  const [recordedSettings, setRecordedSettings] = useState<MediaTrackSettings | null>(null)
  const [clip, setClip] = useState<LoadedClip | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleStopRecording = async () => {
    const recorded = await capture.stopRecording()
    if (!recorded) return
    setRecordedBlob(recorded.blob)
    setRecordedSettings(recorded.settings)
    const loaded = await loadClip(recorded.blob)
    setClip(loaded)
  }

  const handleCompute = async (estimate: SpeedEstimate) => {
    if (!user || !recordedBlob) return
    setSubmitting(true)
    setError(null)
    try {
      const videoPath = await uploadClip(user.id, recordedBlob)
      const attempt = await submitAttempt({
        attemptType,
        estimatedSpeedMph: estimate.speedMph,
        confidenceLevel: estimate.confidence,
        videoPath,
        deviceFrameRate: recordedSettings?.frameRate ? Math.round(recordedSettings.frameRate) : undefined,
      })
      navigate(`/result/${attempt.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit attempt')
      setSubmitting(false)
    }
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1>Record</h1>

      {!guideAcknowledged && <FramingGuide onReady={() => setGuideAcknowledged(true)} />}

      {guideAcknowledged && !clip && (
        <>
          <div style={{ marginBottom: 12 }}>
            {ATTEMPT_TYPES.map((t) => (
              <label key={t.value} style={{ marginRight: 12 }}>
                <input
                  type="radio"
                  checked={attemptType === t.value}
                  onChange={() => setAttemptType(t.value)}
                />
                {t.label}
              </label>
            ))}
          </div>

          {capture.error && <p style={{ color: 'crimson' }}>{capture.error}</p>}

          <video
            ref={capture.videoRef}
            style={{ width: '100%', maxWidth: 480, background: '#000' }}
            playsInline
            muted
          />

          {!capture.isPreviewing && <button onClick={capture.startPreview}>Start camera</button>}
          {capture.isPreviewing && !capture.isRecording && (
            <button onClick={capture.startRecording}>Record</button>
          )}
          {capture.isRecording && <button onClick={handleStopRecording}>Stop</button>}
        </>
      )}

      {clip && !submitting && (
        <>
          <p style={{ color: '#555' }}>
            No automated ball detector yet — tap the ball across a couple of frames and we'll
            compute the speed from that.
          </p>
          <BallMarker
            clip={clip}
            frameRateHint={recordedSettings?.frameRate ?? 30}
            onCompute={handleCompute}
          />
        </>
      )}

      {submitting && <p>Submitting…</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
