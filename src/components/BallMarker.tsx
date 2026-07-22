import { useCallback, useEffect, useRef, useState } from 'react'
import { drawFrameToCanvas, seekToTimestamp, type LoadedClip } from '../capture/frameExtractor'
import {
  REGULATION_VOLLEYBALL_DIAMETER_METERS,
  estimateSpeedFromTrack,
  type BallSighting,
  type SpeedEstimate,
} from '../inference/speedCalc'

// Shared manual ball-marking UI used by both the Record screen and the M0
// spike harness. There is no trained ball detector yet (see docs/plan.md,
// "Ball-Tracking AI"), so this is the interim way sightings get produced —
// the estimateSpeedFromTrack call underneath is exactly what a future
// automated detector would also feed, so swapping it in later only changes
// how sightings are generated, not this compute step.

type MarkMode = 'calibrate' | 'ball'

interface BallMarkerProps {
  clip: LoadedClip
  frameRateHint: number
  onCompute: (estimate: SpeedEstimate, sightingCount: number) => void
}

export function BallMarker({ clip, frameRateHint, onCompute }: BallMarkerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [mode, setMode] = useState<MarkMode>('calibrate')
  const [calibrationPoints, setCalibrationPoints] = useState<{ x: number; y: number }[]>([])
  const [ballDiameterMeters, setBallDiameterMeters] = useState(REGULATION_VOLLEYBALL_DIAMETER_METERS)
  const [sightings, setSightings] = useState<BallSighting[]>([])
  const [error, setError] = useState<string | null>(null)

  const stepSeconds = 1 / frameRateHint

  const redraw = useCallback(() => {
    if (canvasRef.current) drawFrameToCanvas(clip.video, canvasRef.current)
  }, [clip])

  useEffect(() => {
    seekToTimestamp(clip.video, 0).then(() => {
      setCurrentTime(0)
      redraw()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip])

  const seekBy = async (deltaSeconds: number) => {
    const target = Math.min(Math.max(currentTime + deltaSeconds, 0), clip.durationSeconds)
    await seekToTimestamp(clip.video, target)
    setCurrentTime(target)
    redraw()
  }

  const handleCanvasClick: React.MouseEventHandler<HTMLCanvasElement> = (event) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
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
    setError(null)
    if (calibrationPoints.length < 2) {
      setError("Mark two points across the ball's diameter first.")
      return
    }
    if (sightings.length < 2) {
      setError('Mark the ball on at least two frames.')
      return
    }
    try {
      const estimate = estimateSpeedFromTrack(sightings, {
        pointA: calibrationPoints[0],
        pointB: calibrationPoints[1],
        knownDistanceMeters: ballDiameterMeters,
      })
      onCompute(estimate, sightings.length)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not compute speed')
    }
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        style={{ width: '100%', maxWidth: 640, border: '1px solid #ccc', cursor: 'crosshair' }}
      />

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0' }}>
        <button type="button" onClick={() => seekBy(-stepSeconds)}>
          &laquo; prev frame
        </button>
        <span>{currentTime.toFixed(4)}s</span>
        <button type="button" onClick={() => seekBy(stepSeconds)}>
          next frame &raquo;
        </button>
      </div>

      <div style={{ marginBottom: 8 }}>
        <label>
          <input type="radio" checked={mode === 'calibrate'} onChange={() => setMode('calibrate')} />
          Calibrate (tap 2 points across the ball's diameter)
        </label>
        <br />
        <label>
          <input type="radio" checked={mode === 'ball'} onChange={() => setMode('ball')} />
          Mark ball center on this frame
        </label>
      </div>

      <div style={{ marginBottom: 8 }}>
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
        <p style={{ fontSize: 12, color: '#555' }}>Calibration points marked: {calibrationPoints.length} / 2</p>
      </div>

      <div style={{ marginBottom: 8 }}>
        <p>Ball sightings ({sightings.length}):</p>
        <ul>
          {sightings.map((s, i) => (
            <li key={i}>
              t={s.timestampSeconds.toFixed(4)}s ({s.pixelX.toFixed(0)}, {s.pixelY.toFixed(0)}){' '}
              <button type="button" onClick={() => removeSighting(i)}>
                remove
              </button>
            </li>
          ))}
        </ul>
      </div>

      <button type="button" onClick={compute}>
        Compute speed
      </button>

      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  )
}
