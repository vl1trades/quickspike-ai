import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useCameraCapture } from '../capture/useCameraCapture'
import { loadClip, type LoadedClip } from '../capture/frameExtractor'
import { BallMarker } from '../components/BallMarker'
import { FramingGuide } from '../components/FramingGuide'
import { estimateSpeedFromClip, preloadBallDetector } from '../inference/ballDetector'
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
  const [autoDetecting, setAutoDetecting] = useState(false)
  const [autoDetectFailed, setAutoDetectFailed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Warm up the model as soon as this screen opens, so it's likely already
  // loaded by the time the user finishes recording a swing.
  useEffect(() => {
    preloadBallDetector()
  }, [])

  const handleCompute = async (estimate: SpeedEstimate, blobOverride?: Blob) => {
    const blob = blobOverride ?? recordedBlob
    if (!user || !blob) return
    setSubmitting(true)
    setError(null)
    try {
      const videoPath = await uploadClip(user.id, blob)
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

  const handleStopRecording = async () => {
    const recorded = await capture.stopRecording()
    if (!recorded) return
    setRecordedBlob(recorded.blob)
    setRecordedSettings(recorded.settings)
    const loaded = await loadClip(recorded.blob)
    setClip(loaded)

    setAutoDetecting(true)
    setAutoDetectFailed(false)
    try {
      const estimate = await estimateSpeedFromClip(loaded, recorded.settings.frameRate ?? 30)
      if (estimate) {
        await handleCompute(estimate, recorded.blob)
        return
      }
    } catch (err) {
      console.error('Automated ball detection failed, falling back to manual marking', err)
    }
    setAutoDetectFailed(true)
    setAutoDetecting(false)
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

      {autoDetecting && <p>Analyzing your swing…</p>}

      {clip && autoDetectFailed && !submitting && (
        <>
          <p style={{ color: '#555' }}>
            Couldn't automatically track the ball on that clip — tap it across a couple of frames
            and we'll compute the speed from that instead.
          </p>
          <BallMarker
            clip={clip}
            frameRateHint={recordedSettings?.frameRate ?? 30}
            onCompute={(estimate) => handleCompute(estimate)}
          />
        </>
      )}

      {submitting && <p>Submitting…</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
