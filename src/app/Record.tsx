import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useCameraCapture } from '../capture/useCameraCapture'
import { loadClip, type LoadedClip } from '../capture/frameExtractor'
import { FramingGuide } from '../components/FramingGuide'
import {
  calibrateFocalLength,
  estimateSpeedFromClip,
  preloadBallDetector,
  type ClipAnalysisOptions,
  type ClipTiming,
  type DetectionDiagnostics,
} from '../inference/ballDetector'
import type { CameraCalibration } from '../inference/speedCalc'
import { uploadClip } from '../api/storage'
import { submitAttempt, type AttemptType } from '../api/attempts'
import styles from './Record.module.css'

// 'hit' is intentionally omitted from the UI — it's the same action as a
// spike, so offering both just confused the choice. The DB check constraint
// and leaderboard scopes still allow 'hit' for any historical rows, but new
// attempts are only ever 'serve' or 'spike'.
const ATTEMPT_TYPES: { value: AttemptType; label: string }[] = [
  { value: 'serve', label: 'Serve' },
  { value: 'spike', label: 'Spike / Attack' },
]

// Rates an uploaded clip could have been SHOT at. This is the one thing the
// app genuinely can't work out for itself: a phone's 240fps Slo-Mo usually
// reaches the browser laid out on an ordinary 30fps timeline, and nothing in
// the file distinguishes that from real-time 30fps footage. Getting it wrong
// scales the reported speed by the ratio (a 240fps clip read as 30fps comes
// out 8x low), so it's asked rather than guessed. The *timeline* rate — the
// other half of the correction — is measured from the clip itself; see
// inference/timeScale.ts.
const UPLOAD_CAPTURE_FRAME_RATES = [30, 60, 120, 240]
// Only used when the timeline rate can't be measured (browsers without
// requestVideoFrameCallback). Most consumer footage plays back at 30fps.
const UPLOAD_TIMELINE_FRAME_RATE_FALLBACK = 30

// Arm's length — easy for anyone to reproduce consistently without a tape
// measure, which is what a focal-length calibration measurement needs.
const CALIBRATION_DISTANCE_METERS = 0.6
const CALIBRATION_STORAGE_KEY = 'quickspike.focalLengthPx'

export function Record() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const capture = useCameraCapture()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [focalLengthPx, setFocalLengthPx] = useState<number | null>(() => {
    const stored = localStorage.getItem(CALIBRATION_STORAGE_KEY)
    return stored ? Number(stored) : null
  })
  const [calibrating, setCalibrating] = useState(false)
  const [calibrationError, setCalibrationError] = useState<string | null>(null)
  const [calibrationQuality, setCalibrationQuality] = useState<{ detected: number; sampled: number } | null>(null)

  const [guideAcknowledged, setGuideAcknowledged] = useState(false)
  const [attemptType, setAttemptType] = useState<AttemptType>('serve')
  const [clip, setClip] = useState<LoadedClip | null>(null)
  const [isUpload, setIsUpload] = useState(false)
  const [uploadCaptureFrameRate, setUploadCaptureFrameRate] = useState(UPLOAD_CAPTURE_FRAME_RATES[0])
  const [autoDetecting, setAutoDetecting] = useState(false)
  const [timing, setTiming] = useState<ClipTiming | null>(null)
  const [detectionFailure, setDetectionFailure] = useState<DetectionDiagnostics | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Warm up the model as soon as this screen opens, so it's likely already
  // loaded by the time the user finishes recording (or picks) a clip.
  useEffect(() => {
    preloadBallDetector()
  }, [])

  const reset = () => {
    setClip(null)
    setDetectionFailure(null)
    setTiming(null)
    setError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleCaptureCalibration = async () => {
    const video = capture.videoRef.current
    if (!video) return
    setCalibrating(true)
    setCalibrationError(null)
    setCalibrationQuality(null)
    try {
      const result = await calibrateFocalLength(video, CALIBRATION_DISTANCE_METERS)
      if (result === null) {
        setCalibrationError("Couldn't see the ball in any frame — center it, hold steady, and try again.")
        return
      }
      setFocalLengthPx(result.focalLengthPx)
      setCalibrationQuality({ detected: result.framesDetected, sampled: result.framesSampled })
      localStorage.setItem(CALIBRATION_STORAGE_KEY, String(result.focalLengthPx))
      // The recording view mounts its own <video> element, so stop the
      // calibration preview and let the user re-start the camera there —
      // otherwise the stream stays attached to the now-unmounted calibration
      // video and the recording preview shows black.
      capture.stopPreview()
    } catch (err) {
      setCalibrationError(err instanceof Error ? err.message : 'Calibration failed')
    } finally {
      setCalibrating(false)
    }
  }

  const handleRecalibrate = () => {
    setFocalLengthPx(null)
    setCalibrationQuality(null)
    localStorage.removeItem(CALIBRATION_STORAGE_KEY)
  }

  // Live recording gets true 3D speed (calibration is only meaningful for
  // footage shot through the just-calibrated camera/zoom); uploaded files
  // have no live camera to calibrate against, so they keep the original 2D
  // approximation regardless of whether a calibration happens to be cached.
  const processClip = async (
    blob: Blob,
    analysisOptions: ClipAnalysisOptions,
    deviceFrameRate: number | undefined,
    useLiveCalibration: boolean,
  ) => {
    setError(null)
    setDetectionFailure(null)
    setTiming(null)

    let loaded: LoadedClip
    try {
      loaded = await loadClip(blob)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that video')
      return
    }
    setClip(loaded)

    const calibration: CameraCalibration | undefined =
      useLiveCalibration && focalLengthPx
        ? {
            focalLengthPx,
            principalPointX: loaded.video.videoWidth / 2,
            principalPointY: loaded.video.videoHeight / 2,
          }
        : undefined

    setAutoDetecting(true)
    let result: Awaited<ReturnType<typeof estimateSpeedFromClip>>
    try {
      result = await estimateSpeedFromClip(loaded, analysisOptions, calibration)
    } catch (err) {
      setAutoDetecting(false)
      setError(err instanceof Error ? err.message : 'Ball detection crashed unexpectedly')
      return
    }
    setAutoDetecting(false)
    setTiming(result.diagnostics.timing)
    // Only the failure path below normally surfaces these — but a "success"
    // with an implausible (e.g. near-zero) speed is just as undebuggable
    // without them, and there's no UI for it since the screen navigates away
    // on submit. Console is the only place to see this once it's shipped.
    console.log('[QuickSpike] detection diagnostics', result.diagnostics, 'estimate', result.estimate)

    if (!result.estimate) {
      setDetectionFailure(result.diagnostics)
      return
    }

    if (!user) return
    setSubmitting(true)
    try {
      const videoPath = await uploadClip(user.id, blob)
      const attempt = await submitAttempt({
        attemptType,
        estimatedSpeedMph: result.estimate.speedMph,
        confidenceLevel: result.estimate.confidence,
        videoPath,
        deviceFrameRate,
      })
      // Passed via router state (not persisted) so a fresh submit can show
      // its own diagnostics on the Result screen without a devtools cable —
      // browsing to the same result later (e.g. from Progress) won't have
      // this state and just won't render the debug block. See M0 open
      // question in docs/HANDOFF.md.
      navigate(`/result/${attempt.id}`, {
        state: { diagnostics: result.diagnostics, peakWindowStats: result.estimate.peakWindowStats },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit attempt')
      setSubmitting(false)
    }
  }

  const handleStopRecording = async () => {
    const recorded = await capture.stopRecording()
    if (!recorded) return
    setIsUpload(false)
    const fps = recorded.settings.frameRate ?? 30
    const deviceFrameRate = recorded.settings.frameRate ? Math.round(recorded.settings.frameRate) : undefined
    // Live capture is never slow motion: the browser hands back frames on a
    // real-time timeline, so capture and timeline rates are the same and no
    // correction applies.
    await processClip(
      recorded.blob,
      { captureFrameRate: fps, timelineFrameRateFallback: fps },
      deviceFrameRate,
      true,
    )
  }

  const handleFileSelected: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsUpload(true)
    await processClip(
      file,
      {
        captureFrameRate: uploadCaptureFrameRate,
        timelineFrameRateFallback: UPLOAD_TIMELINE_FRAME_RATE_FALLBACK,
      },
      undefined,
      false,
    )
  }

  return (
    <div>
      <h1>Record</h1>

      {!guideAcknowledged && <FramingGuide onReady={() => setGuideAcknowledged(true)} />}

      {guideAcknowledged && focalLengthPx === null && !clip && (
        <section className={styles.section}>
          <h2>Quick calibration</h2>
          <p className={styles.helperText}>
            Hold the volleyball at arm's length (about {Math.round(CALIBRATION_DISTANCE_METERS * 100)}cm),
            centered and fully in frame, and hold it steady for about a second after you tap Capture.
            This is what lets speed be measured accurately no matter which direction a spike travels —
            including toward or away from the camera. It's a one-time setup: you won't need to redo it
            unless you change phones or zoom level.
          </p>
          <p className={styles.warningBox}>
            For a trustworthy number, record on a phone. Phone cameras shoot at 120–240fps; a laptop
            webcam is usually only 30fps, which is too slow to catch a real spike and will read low
            speeds with a "low confidence" label.
          </p>

          {capture.error && <p className={styles.errorText}>{capture.error}</p>}
          {calibrationError && <p className={styles.errorText}>{calibrationError}</p>}

          <video ref={capture.videoRef} className={styles.video} playsInline muted />

          <div className={styles.controls}>
            {!capture.isPreviewing && (
              <button className={styles.primaryButton} onClick={capture.startPreview}>
                Start camera
              </button>
            )}
            {capture.isPreviewing && (
              <button className={styles.primaryButton} onClick={handleCaptureCalibration} disabled={calibrating}>
                {calibrating ? 'Calibrating…' : 'Capture'}
              </button>
            )}
          </div>
        </section>
      )}

      {guideAcknowledged && focalLengthPx !== null && !clip && (
        <>
          <div className={styles.topRow}>
            <div className={styles.radioRow}>
              {ATTEMPT_TYPES.map((t) => (
                <label key={t.value} className={styles.radioLabel}>
                  <input
                    type="radio"
                    checked={attemptType === t.value}
                    onChange={() => setAttemptType(t.value)}
                  />
                  {t.label}
                </label>
              ))}
            </div>
            <button className={styles.recalibrateButton} onClick={handleRecalibrate}>
              Recalibrate
            </button>
          </div>

          {calibrationQuality && (
            <p className={`${styles.qualityBanner} ${calibrationQuality.detected >= 4 ? styles.qualityGood : styles.qualityWeak}`}>
              Calibrated — ball detected in {calibrationQuality.detected} of {calibrationQuality.sampled}{' '}
              frames.
              {calibrationQuality.detected < 4 &&
                ' That’s a weak read; consider tapping Recalibrate with the ball held steadier and fully in frame.'}
            </p>
          )}

          {capture.error && <p className={styles.errorText}>{capture.error}</p>}
          {error && <p className={styles.errorText}>{error}</p>}

          <video ref={capture.videoRef} className={styles.video} playsInline muted />

          <div className={styles.controls}>
            {!capture.isPreviewing && (
              <button className={styles.primaryButton} onClick={capture.startPreview}>
                Start camera
              </button>
            )}
            {capture.isPreviewing && !capture.isRecording && (
              <button className={styles.primaryButton} onClick={capture.startRecording}>
                Record
              </button>
            )}
            {capture.isRecording && (
              <button className={styles.primaryButton} onClick={handleStopRecording}>
                Stop
              </button>
            )}
          </div>

          <div className={styles.divider}>
            <p className={styles.helperText}>
              Can't record right now? Upload an existing clip instead. Only the first 240 frames get
              analyzed, so trim it to just the swing for the best shot at a detection. Uploaded clips
              use a simpler 2D estimate — the calibration above only applies to your own camera.
            </p>

            <label className={styles.selectLabel}>
              Filmed at
              <select
                className={styles.select}
                value={uploadCaptureFrameRate}
                onChange={(e) => setUploadCaptureFrameRate(Number(e.target.value))}
              >
                {UPLOAD_CAPTURE_FRAME_RATES.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}fps{rate >= 120 ? ' (Slo-Mo)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p className={styles.smallHelperText}>
              Pick the setting the phone recorded at, not how the clip looks when it plays. An iPhone
              Slo-Mo clip is 240fps even though it plays back slowed — say 30fps for it and the speed
              comes out 8× too low.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={handleFileSelected}
              className={styles.fileInput}
            />
          </div>
        </>
      )}

      {autoDetecting && <p className={styles.statusText}>Analyzing {isUpload ? 'the uploaded clip' : 'your swing'}…</p>}

      {/* Shown because the slow-motion correction multiplies the reported
          speed outright — if the clip's timeline was misread, the number is
          wrong by exactly this factor and nothing else would reveal it. */}
      {timing && (
        <p className={styles.timingNote}>
          Clip timeline {Math.round(timing.timelineFrameRate)}fps
          {timing.measuredTimelineFrameRate === null ? ' (assumed — not measurable)' : ' (measured)'},
          filmed at {timing.captureFrameRate}fps —{' '}
          {timing.timeScale === 1
            ? 'no slow-motion correction needed'
            : `speeds scaled up ${(1 / timing.timeScale).toFixed(1)}× to real time`}
          .
        </p>
      )}

      {clip && detectionFailure && !submitting && (
        <section className={styles.failureCard}>
          <h2 className={styles.failureTitle}>Couldn't track the ball on that clip</h2>
          <p className={styles.helperText}>
            {detectionFailure.modelLoadError
              ? `The detection model failed to load: ${detectionFailure.modelLoadError}`
              : `Scanned ${detectionFailure.framesScanned} frames and found ${detectionFailure.detectionsFound} usable sighting${detectionFailure.detectionsFound === 1 ? '' : 's'} (need at least 2). Highest confidence seen: ${(detectionFailure.maxConfidenceSeen * 100).toFixed(0)}%.`}
          </p>
          <p className={styles.helperText}>
            Try a clip with a clearer, closer, less-obstructed view of the ball — see the recording
            guide at the top of this screen for what tends to work.
          </p>
          <button className={styles.primaryButton} onClick={reset}>
            Try another clip
          </button>
        </section>
      )}

      {submitting && <p className={styles.statusText}>Submitting…</p>}
      {error && clip && !detectionFailure && <p className={styles.errorText}>{error}</p>}
    </div>
  )
}
