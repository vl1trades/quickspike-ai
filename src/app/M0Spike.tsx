import { useState } from 'react'
import { useCameraCapture } from '../capture/useCameraCapture'
import { loadClip, measureTimelineFrameRate, type LoadedClip } from '../capture/frameExtractor'
import { BallMarker } from '../components/BallMarker'
import type { SpeedEstimate } from '../inference/speedCalc'

// M0 technical spike (PRD §15, docs/plan.md "Verification"): validates the
// capture -> frame-extraction -> speed-calc pipeline against a real radar
// gun, decoupled from the automated YOLOv8n ball detector (which needs a
// trained model this harness doesn't have yet). The ball-marking UI itself
// lives in src/components/BallMarker.tsx, shared with the real Record screen.
// This page is NOT the V1 Record screen — no styling investment, no
// persistence, results aren't submitted anywhere.

export function M0Spike() {
  const capture = useCameraCapture()
  const [clip, setClip] = useState<LoadedClip | null>(null)
  const [recordedSettings, setRecordedSettings] = useState<MediaTrackSettings | null>(null)
  // `track.getSettings().frameRate` is optional per spec and several mobile
  // browsers omit it, so it can't be trusted alone — measuring actual
  // presented frames (same technique the upload path uses, see
  // capture/frameExtractor.ts) gives a real number regardless.
  const [measuredFrameRate, setMeasuredFrameRate] = useState<number | null>(null)
  const [measuringFrameRate, setMeasuringFrameRate] = useState(false)
  const [result, setResult] = useState<SpeedEstimate | null>(null)

  const handleStopRecording = async () => {
    const recorded = await capture.stopRecording()
    if (!recorded) return
    setRecordedSettings(recorded.settings)
    const loaded = await loadClip(recorded.blob)
    setClip(loaded)
    setResult(null)
    setMeasuredFrameRate(null)
    setMeasuringFrameRate(true)
    const measured = await measureTimelineFrameRate(loaded)
    setMeasuredFrameRate(measured)
    setMeasuringFrameRate(false)
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1>QuickSpike — M0 Accuracy Spike</h1>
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
        {!capture.isPreviewing && !clip && <button onClick={capture.startPreview}>Start camera</button>}
        {capture.isPreviewing && !capture.isRecording && !clip && (
          <button onClick={capture.startRecording}>Record</button>
        )}
        {capture.isRecording && <button onClick={handleStopRecording}>Stop</button>}
      </section>

      {clip && (
        <>
          <p>
            Duration: {clip.durationSeconds.toFixed(2)}s @ {recordedSettings?.width}x{recordedSettings?.height}
            <br />
            Reported: {recordedSettings?.frameRate ?? 'unknown (browser did not report it)'}fps
            <br />
            Measured:{' '}
            {measuringFrameRate
              ? 'measuring…'
              : (measuredFrameRate ?? 'unavailable (no requestVideoFrameCallback on this browser)')}
            {typeof measuredFrameRate === 'number' ? 'fps' : ''}
            {typeof measuredFrameRate === 'number' && measuredFrameRate < 120 && (
              <strong style={{ color: '#b45309' }}> — below the 120fps high-confidence floor</strong>
            )}
          </p>

          <BallMarker
            clip={clip}
            frameRateHint={measuredFrameRate ?? recordedSettings?.frameRate ?? 30}
            onCompute={setResult}
          />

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
