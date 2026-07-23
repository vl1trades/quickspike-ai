import { useEffect, useRef, useState } from 'react'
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

// Assumed sampling rate for uploaded files, since there's no reliable,
// cheap way to read a video file's actual encoded frame rate in the
// browser (unlike live capture, where getUserMedia reports it directly via
// MediaTrackSettings). This is deliberately conservative — most consumer
// footage is 30fps — and will typically land uploaded clips in the
// low-confidence band, which is honest given we don't actually know the
// source frame rate.
const ASSUMED_UPLOAD_FRAME_RATE = 30

export function Record() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const capture = useCameraCapture()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [guideAcknowledged, setGuideAcknowledged] = useState(false)
  const [attemptType, setAttemptType] = useState<AttemptType>('serve')
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null)
  const [frameRateHint, setFrameRateHint] = useState(30)
  const [deviceFrameRate, setDeviceFrameRate] = useState<number | undefined>(undefined)
  const [clip, setClip] = useState<LoadedClip | null>(null)
  const [isUpload, setIsUpload] = useState(false)
  const [autoDetecting, setAutoDetecting] = useState(false)
  const [autoDetectFailed, setAutoDetectFailed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Warm up the model as soon as this screen opens, so it's likely already
  // loaded by the time the user finishes recording (or picks) a clip.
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
        deviceFrameRate,
      })
      navigate(`/result/${attempt.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit attempt')
      setSubmitting(false)
    }
  }

  const processClip = async (blob: Blob, resolvedFrameRateHint: number) => {
    setRecordedBlob(blob)
    setFrameRateHint(resolvedFrameRateHint)
    setError(null)

    let loaded: LoadedClip
    try {
      loaded = await loadClip(blob)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that video')
      return
    }
    setClip(loaded)

    setAutoDetecting(true)
    setAutoDetectFailed(false)
    try {
      const estimate = await estimateSpeedFromClip(loaded, resolvedFrameRateHint)
      if (estimate) {
        await handleCompute(estimate, blob)
        return
      }
    } catch (err) {
      console.error('Automated ball detection failed, falling back to manual marking', err)
    }
    setAutoDetectFailed(true)
    setAutoDetecting(false)
  }

  const handleStopRecording = async () => {
    const recorded = await capture.stopRecording()
    if (!recorded) return
    setIsUpload(false)
    const fps = recorded.settings.frameRate ?? 30
    setDeviceFrameRate(recorded.settings.frameRate ? Math.round(recorded.settings.frameRate) : undefined)
    await processClip(recorded.blob, fps)
  }

  const handleFileSelected: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file later
    if (!file) return
    setIsUpload(true)
    setDeviceFrameRate(undefined) // genuinely unknown for an uploaded file — don't fabricate a value
    await processClip(file, ASSUMED_UPLOAD_FRAME_RATE)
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
          {error && <p style={{ color: 'crimson' }}>{error}</p>}

          <video
            ref={capture.videoRef}
            style={{ width: '100%', maxWidth: 480, background: '#000' }}
            playsInline
            muted
          />

          <div style={{ marginTop: 8 }}>
            {!capture.isPreviewing && <button onClick={capture.startPreview}>Start camera</button>}
            {capture.isPreviewing && !capture.isRecording && (
              <button onClick={capture.startRecording}>Record</button>
            )}
            {capture.isRecording && <button onClick={handleStopRecording}>Stop</button>}
          </div>

          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #ddd' }}>
            <p style={{ color: '#555', marginBottom: 4 }}>
              Can't record right now? Upload an existing clip instead. We don't know its real frame
              rate, so results usually come back low-confidence — and only the first ~8 seconds get
              analyzed, so trim it to just the swing for the best shot at a detection.
            </p>
            <input ref={fileInputRef} type="file" accept="video/*" onChange={handleFileSelected} />
          </div>
        </>
      )}

      {autoDetecting && <p>Analyzing {isUpload ? 'the uploaded clip' : 'your swing'}…</p>}

      {clip && autoDetectFailed && !submitting && (
        <>
          <p style={{ color: '#555' }}>
            Couldn't automatically track the ball on that clip — tap it across a couple of frames
            and we'll compute the speed from that instead.
          </p>
          <BallMarker
            clip={clip}
            frameRateHint={frameRateHint}
            onCompute={(estimate) => handleCompute(estimate)}
          />
        </>
      )}

      {submitting && <p>Submitting…</p>}
      {error && clip && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
