import { useCallback, useEffect, useRef, useState } from 'react'
import { useCameraCapture } from '../capture/useCameraCapture'
import { drawFrameToCanvas, loadClip, releaseClip, seekToTimestamp, type LoadedClip } from '../capture/frameExtractor'
import {
  REGULATION_VOLLEYBALL_DIAMETER_METERS,
  estimateSpeedFromTrack,
  type BallSighting,
  type SpeedEstimate,
} from '../inference/speedCalc'

// M0 technical spike (PRD §15, docs/plan.md "Verification"): validates the
// capture -> frame-extraction -> speed-calc pipeline against a real radar
// gun, decoupled from the automated YOLOv8n ball detector (which needs a
// trained model this harness doesn't have yet). The ball is marked manually
// by clicking each frame — this isolates the question M0 exists to answer
// ("is the frame-rate/pixel-math approach accurate enough on real phones?")
// from "does the trained detector work?", which is a separate, later effort.
// This is NOT the V1 Record screen — no styling investment, no persistence.

type MarkMode = 'calibrate' | 'ball'

export function M0Spike() {
  const capture = useCameraCapture()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const [clip, setClip] = useState<LoadedClip | null>(null)
  const [recordedSettings, setRecordedSettings] = useState<MediaTrackSettings | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [mode, setMode] = useState<MarkMode>('calibrate')
  const [calibrationPoints, setCalibrationPoints] = useState<{ x: number; y: number }[]>([])
  const [ballDiameterMeters, setBallDiameterMeters] = useState(REGULATION_VOLLEYBALL_DIAMETER_METERS)
  const [sightings, setSightings] = useState<BallSighting[]>([])
  const [result, setResult] = useState<SpeedEstimate | null>(null)
  const [resultError, setResultError] = useState<string | null>(null)

  const stepSeconds = 1 / (recordedSettings?.frameRate ?? 30)

  useEffect(() => {
    return () => {
      if (clip) releaseClip(clip)
    }
  }, [clip])

  const redraw = useCallback(() => {
    if (clip && canvasRef.current) {
      drawFrameToCanvas(clip.video, canvasRef.current)
    }
  }, [clip])

  const handleStopRecording = async () => {
    const recorded = await capture.stopRecording()
    if (!recorded) return
    setRecordedSettings(recorded.settings)
    const loaded = await loadClip(recorded.blob)
    setClip(loaded)
    await seekToTimestamp(loaded.video, 0)
    setCurrentTime(0)
    setCalibrationPoints([])
    setSightings([])
    setResult(null)
    setResultError(null)
    requestAnimationFrame(redraw)
  }

  const seekBy = async (deltaSeconds: number) => {
    if (!clip) return
    const target = Math.min(Math.max(currentTime + deltaSeconds, 0), clip.durationSeconds)
    await seekToTimestamp(clip.video, target)
    setCurrentTime(target)
    redraw()
  }

  const handleCanvasClick: React.MouseEventHandler<HTMLCanvasElement> = (event) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    // Scale from displayed CSS size back to the canvas's native pixel grid,
    // since the canvas is styled to fit the layout but drawn at video resolution.
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const x = (event.clientX - rect.left) * scaleX
    const y = (event.clientY - rect.top) * scaleY

    if (mode === 'calibrate') {
      setCalibrationPoints((prev) => (prev.length >= 2 ? [{ x, y }] : [...prev, { x, y }]))
    } else {
      setSightings((prev) => [...prev, { timestampSeconds: currentTime, pixelX: x, pixelY: y }])
    }
  }

  const removeSighting = (index: number) => {
    setSightings((prev) => prev.filter((_, i) => i !== index))
  }

  const compute = () => {
    setResultError(null)
    if (calibrationPoints.length < 2) {
      setResultError('Mark two calibration points spanning the ball diameter first.')
      return
    }
    if (sightings.length < 2) {
      setResultError('Mark the ball on at least two frames.')
      return
    }
    try {
      const estimate = estimateSpeedFromTrack(sightings, {
        pointA: calibrationPoints[0],
        pointB: calibrationPoints[1],
        knownDistanceMeters: ballDiameterMeters,
      })
      setResult(estimate)
    } catch (err) {
      setResultError(err instanceof Error ? err.message : 'Could not compute speed')
    }
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1>SpikeIQ — M0 Accuracy Spike</h1>
      <p style={{ color: '#555' }}>
        Test harness only. Record a serve/hit, manually mark the ball across a few frames, and
        compare the resulting speed estimate against a real radar gun reading of the same swing.
      </p>

      {capture.error && <p style={{ color: 'crimson' }}>{capture.error}</p>}

      <section style={{ marginBottom: 16 }}>
        <video
          ref={capture.videoRef}
          style={{ width: '100%', maxWidth: 480, background: '#000', display: clip ? 'none' : 'block' }}
          playsInline
          muted
        />
        {!capture.isPreviewing && !clip && (
          <button onClick={capture.startPreview}>Start camera</button>
        )}
        {capture.isPreviewing && !capture.isRecording && !clip && (
          <button onClick={capture.startRecording}>Record</button>
        )}
        {capture.isRecording && <button onClick={handleStopRecording}>Stop</button>}
      </section>

      {clip && (
        <>
          <section style={{ marginBottom: 8 }}>
            <p>
              Duration: {clip.durationSeconds.toFixed(2)}s — Negotiated:{' '}
              {recordedSettings?.frameRate ?? 'unknown'}fps @ {recordedSettings?.width}x
              {recordedSettings?.height}
              {recordedSettings && recordedSettings.frameRate && recordedSettings.frameRate < 120 && (
                <strong style={{ color: '#b45309' }}> — below the 120fps high-confidence floor</strong>
              )}
            </p>
          </section>

          <section style={{ marginBottom: 8 }}>
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              style={{ width: '100%', maxWidth: 640, border: '1px solid #ccc', cursor: 'crosshair' }}
            />
          </section>

          <section style={{ marginBottom: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
            <button onClick={() => seekBy(-stepSeconds)}>&laquo; prev frame</button>
            <span>{currentTime.toFixed(4)}s</span>
            <button onClick={() => seekBy(stepSeconds)}>next frame &raquo;</button>
          </section>

          <section style={{ marginBottom: 8 }}>
            <label>
              <input
                type="radio"
                checked={mode === 'calibrate'}
                onChange={() => setMode('calibrate')}
              />
              Calibrate (click 2 points across the ball's diameter)
            </label>
            <br />
            <label>
              <input type="radio" checked={mode === 'ball'} onChange={() => setMode('ball')} />
              Mark ball center on this frame
            </label>
          </section>

          <section style={{ marginBottom: 8 }}>
            <label>
              Known reference distance (meters):{' '}
              <input
                type="number"
                step="0.001"
                value={ballDiameterMeters}
                onChange={(e) => setBallDiameterMeters(Number(e.target.value))}
                style={{ width: 80 }}
              />
            </label>
            <p style={{ fontSize: 12, color: '#555' }}>
              Calibration points marked: {calibrationPoints.length} / 2
            </p>
          </section>

          <section style={{ marginBottom: 8 }}>
            <p>Ball sightings ({sightings.length}):</p>
            <ul>
              {sightings.map((s, i) => (
                <li key={i}>
                  t={s.timestampSeconds.toFixed(4)}s ({s.pixelX.toFixed(0)}, {s.pixelY.toFixed(0)}){' '}
                  <button onClick={() => removeSighting(i)}>remove</button>
                </li>
              ))}
            </ul>
          </section>

          <button onClick={compute}>Compute speed</button>

          {resultError && <p style={{ color: 'crimson' }}>{resultError}</p>}

          {result && (
            <section style={{ marginTop: 12, padding: 12, border: '1px solid #ccc' }}>
              <h2>
                {result.speedMph.toFixed(1)} mph — {result.confidence} confidence
              </h2>
              <p>
                Implied sampling rate: {result.impliedFrameRate.toFixed(1)}fps ({result.speedMetersPerSecond.toFixed(2)} m/s)
              </p>
              <p style={{ fontSize: 12, color: '#555' }}>
                Compare this against a radar gun reading of the same swing. Record the delta —
                that's the number that decides whether the web-first approach clears the PRD's
                accuracy bar (§11.1: majority of readings within ~10% of radar).
              </p>
            </section>
          )}
        </>
      )}
    </div>
  )
}
