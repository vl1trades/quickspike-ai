import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useStats } from '../lib/StatsContext'
import { useCameraCapture } from '../capture/useCameraCapture'
import { loadClip, type LoadedClip } from '../capture/frameExtractor'
import { FramingGuide } from '../components/FramingGuide'
import { Button, Pill } from '../components/Primitives'
import { AnalysisOverlay } from '../components/AnalysisOverlay'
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
import { submitAttempt } from '../api/attempts'
import { ATTEMPT_TYPES, ATTEMPT_TYPE_LONG_LABEL, type AttemptType } from '../lib/attemptTypes'
import styles from './Record.module.css'

// All three PRD §7.1 attempt types. 'hit' was dropped from the UI early on as
// being indistinguishable from a spike; it's back because the PRD calls for
// all three and a practice rep is something players want logged without it
// polluting their spike PR.
const ATTEMPT_TYPE_OPTIONS = ATTEMPT_TYPES.map((value) => ({
  value,
  label: ATTEMPT_TYPE_LONG_LABEL[value],
}))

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
const GUIDE_SEEN_KEY = 'quickspike.guideSeen'

export function Record() {
  const { user } = useAuth()
  const { refresh } = useStats()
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

  // Remembered across sessions: re-reading the same five tips before every
  // single recording is exactly the "lecture" PRD §12 warns against. It stays
  // reachable from the header button.
  const [guideAcknowledged, setGuideAcknowledged] = useState(
    () => localStorage.getItem(GUIDE_SEEN_KEY) === '1',
  )
  const [attemptType, setAttemptType] = useState<AttemptType>('spike')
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

  const acknowledgeGuide = () => {
    localStorage.setItem(GUIDE_SEEN_KEY, '1')
    setGuideAcknowledged(true)
  }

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
    console.log(
      '[QuickSpike] detection diagnostics',
      result.diagnostics,
      'estimate',
      result.estimate,
      'comparison',
      result.comparison,
    )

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
      // The shared stats cache is now stale — a new attempt changes the
      // streak, the bests, and possibly a badge. Refresh before navigating so
      // Home and Progress don't show pre-submit numbers when the user gets
      // back to them.
      void refresh()
      // Passed via router state (not persisted) so a fresh submit can show
      // its own diagnostics on the Result screen without a devtools cable —
      // browsing to the same result later (e.g. from Progress) won't have
      // this state and just won't render the debug block. See M0 open
      // question in docs/HANDOFF.md.
      navigate(`/result/${attempt.id}`, {
        state: {
          diagnostics: result.diagnostics,
          peakWindowStats: result.estimate.peakWindowStats,
          comparison: result.comparison,
          fresh: true,
        },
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

  const busy = autoDetecting || submitting

  if (!guideAcknowledged) {
    return <FramingGuide onReady={acknowledgeGuide} />
  }

  return (
    <div className={styles.page}>
      <AnalysisOverlay
        active={busy}
        stage={submitting ? 'submitting' : 'analyzing'}
        isUpload={isUpload}
      />

      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Record</h1>
          <p className={styles.subtitle}>
            {focalLengthPx === null ? 'One-time calibration first' : 'Line up the shot and go'}
          </p>
        </div>
        <button type="button" className={styles.guideButton} onClick={() => setGuideAcknowledged(false)}>
          Setup guide
        </button>
      </header>

      {/* ---------- calibration ---------- */}
      {focalLengthPx === null && !clip && (
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Quick calibration</h2>
            <Pill tone="accent">One time</Pill>
          </div>
          <p className={styles.helperText}>
            Hold the volleyball at arm's length (about{' '}
            {Math.round(CALIBRATION_DISTANCE_METERS * 100)}cm), centered and fully in frame, and hold
            steady for about a second after you tap Capture. This is what lets speed be measured
            correctly no matter which direction the ball travels — including straight at the camera.
          </p>

          <div className={styles.notice}>
            Record on a phone for a trustworthy number. Phones shoot at 120–240fps; a laptop webcam
            is usually 30fps, too slow to catch a real spike — those read low and get an estimated
            range instead of a figure.
          </div>

          {capture.error && <p className={styles.errorText}>{capture.error}</p>}
          {calibrationError && <p className={styles.errorText}>{calibrationError}</p>}

          <div className={styles.viewfinder}>
            <video ref={capture.videoRef} className={styles.video} playsInline muted />
            {capture.isPreviewing && (
              <div className={styles.reticle} aria-hidden="true">
                <span className={styles.reticleRing} />
              </div>
            )}
            {!capture.isPreviewing && (
              <div className={styles.viewfinderIdle}>Camera off</div>
            )}
          </div>

          {!capture.isPreviewing ? (
            <Button full onClick={capture.startPreview}>
              Start camera
            </Button>
          ) : (
            <Button full onClick={handleCaptureCalibration} disabled={calibrating}>
              {calibrating ? 'Calibrating…' : 'Capture calibration'}
            </Button>
          )}
        </section>
      )}

      {/* ---------- ready to record ---------- */}
      {focalLengthPx !== null && !clip && (
        <>
          <div className={styles.typeRow} role="radiogroup" aria-label="Attempt type">
            {ATTEMPT_TYPE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={attemptType === option.value}
                className={`${styles.typeButton} ${attemptType === option.value ? styles.typeActive : ''}`}
                onClick={() => setAttemptType(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {calibrationQuality && (
            <div
              className={`${styles.qualityBanner} ${
                calibrationQuality.detected >= 4 ? styles.qualityGood : styles.qualityWeak
              }`}
            >
              Calibrated — ball detected in {calibrationQuality.detected} of{' '}
              {calibrationQuality.sampled} frames.
              {calibrationQuality.detected < 4 &&
                " That's a weak read; recalibrate with the ball held steadier and fully in frame."}
            </div>
          )}

          {capture.error && <p className={styles.errorText}>{capture.error}</p>}
          {error && <p className={styles.errorText}>{error}</p>}

          <div className={styles.viewfinder}>
            <video ref={capture.videoRef} className={styles.video} playsInline muted />
            {!capture.isPreviewing && <div className={styles.viewfinderIdle}>Camera off</div>}
            {capture.isRecording && (
              <div className={styles.recBadge}>
                <span className={styles.recDot} aria-hidden="true" />
                REC
              </div>
            )}
          </div>

          <div className={styles.shutterRow}>
            {!capture.isPreviewing && (
              <Button full onClick={capture.startPreview}>
                Start camera
              </Button>
            )}
            {capture.isPreviewing && !capture.isRecording && (
              <button
                type="button"
                className={styles.shutter}
                onClick={capture.startRecording}
                aria-label="Start recording"
              >
                <span className={styles.shutterInner} />
              </button>
            )}
            {capture.isRecording && (
              <button
                type="button"
                className={`${styles.shutter} ${styles.shutterRecording}`}
                onClick={handleStopRecording}
                aria-label="Stop recording"
              >
                <span className={styles.shutterStop} />
              </button>
            )}
          </div>

          <button type="button" className={styles.recalibrate} onClick={handleRecalibrate}>
            Recalibrate camera
          </button>

          {/* ---------- upload fallback ---------- */}
          <section className={styles.uploadCard}>
            <h2 className={styles.cardTitle}>Or upload a clip</h2>
            <p className={styles.helperText}>
              Only the first 240 frames get analyzed, so trim to just the swing. Uploaded clips use
              the simpler 2D estimate — calibration only applies to your own live camera.
            </p>

            <label className={styles.selectLabel}>
              <span className={styles.selectCaption}>Filmed at</span>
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
              Pick what the phone recorded at, not how the clip looks when it plays. An iPhone Slo-Mo
              clip is 240fps even though it plays back slowed — call it 30fps and the speed comes out
              8× too low.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={handleFileSelected}
              className={styles.fileInput}
              id="clip-upload"
            />
            <label htmlFor="clip-upload" className={styles.fileLabel}>
              Choose a video
            </label>
          </section>
        </>
      )}

      {/* Shown because the slow-motion correction multiplies the reported
          speed outright — if the clip's timeline was misread, the number is
          wrong by exactly this factor and nothing else would reveal it. */}
      {timing && (
        <p className={styles.timingNote}>
          Clip timeline {Math.round(timing.timelineFrameRate)}fps
          {timing.measuredTimelineFrameRate === null ? ' (assumed)' : ' (measured)'}, filmed at{' '}
          {timing.captureFrameRate}fps —{' '}
          {timing.timeScale === 1
            ? 'no slow-motion correction needed'
            : `speeds scaled up ${(1 / timing.timeScale).toFixed(1)}× to real time`}
          .
        </p>
      )}

      {clip && detectionFailure && !submitting && (
        <section className={styles.failureCard}>
          <h2 className={styles.cardTitle}>Couldn't track the ball</h2>
          <p className={styles.helperText}>
            {detectionFailure.modelLoadError
              ? `The detection model failed to load: ${detectionFailure.modelLoadError}`
              : `Scanned ${detectionFailure.framesScanned} frames and found ${detectionFailure.detectionsFound} usable sighting${
                  detectionFailure.detectionsFound === 1 ? '' : 's'
                } (need at least 2). Highest confidence seen: ${(
                  detectionFailure.maxConfidenceSeen * 100
                ).toFixed(0)}%.`}
          </p>
          <p className={styles.helperText}>
            Try a clip with a clearer, closer, less obstructed view of the ball — the setup guide has
            what tends to work.
          </p>
          <div className={styles.failureActions}>
            <Button onClick={reset}>Try another clip</Button>
            <Button variant="secondary" onClick={() => setGuideAcknowledged(false)}>
              Setup guide
            </Button>
          </div>
        </section>
      )}

      {error && clip && !detectionFailure && <p className={styles.errorText}>{error}</p>}
    </div>
  )
}
