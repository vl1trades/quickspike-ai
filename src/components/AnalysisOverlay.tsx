import { useEffect, useState } from 'react'
import styles from './AnalysisOverlay.module.css'

// Full-screen state while a clip is being analyzed and submitted.
//
// The messages are driven by elapsed time, not by real pipeline progress: the
// detector reports nothing until it finishes, and the honest options were a
// fake progress bar or none at all. Rotating status copy tells the user what
// the wait is for without claiming to know how far along it is — the ring is
// deliberately indeterminate for the same reason.

const ANALYZING_STAGES = [
  'Loading the detector…',
  'Scanning frames for the ball…',
  'Tracking the flight path…',
  'Fitting the trajectory…',
  'Finding the fastest moment…',
]

const STAGE_INTERVAL_MS = 2200

export function AnalysisOverlay({
  active,
  stage,
  isUpload,
}: {
  active: boolean
  stage: 'analyzing' | 'submitting'
  isUpload: boolean
}) {
  const [messageIndex, setMessageIndex] = useState(0)

  useEffect(() => {
    if (!active || stage !== 'analyzing') {
      setMessageIndex(0)
      return
    }
    const timer = setInterval(() => {
      // Holds on the last message rather than looping — cycling back to
      // "Loading the detector…" after 20 seconds would read as a hang.
      setMessageIndex((current) => Math.min(current + 1, ANALYZING_STAGES.length - 1))
    }, STAGE_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [active, stage])

  if (!active) return null

  return (
    <div className={styles.overlay} role="status" aria-live="polite">
      <div className={styles.ring} aria-hidden="true">
        <span className={styles.ringArc} />
        <span className={styles.ringBall} />
      </div>

      <p className={styles.headline}>
        {stage === 'submitting'
          ? 'Saving your attempt…'
          : `Analyzing ${isUpload ? 'the clip' : 'your swing'}`}
      </p>
      <p className={styles.detail}>
        {stage === 'submitting' ? 'Uploading the clip and checking for a record.' : ANALYZING_STAGES[messageIndex]}
      </p>

      {stage === 'analyzing' && (
        <p className={styles.note}>
          Playback is slowed to a quarter speed so every frame gets inspected — this takes a few
          times longer than the clip itself.
        </p>
      )}
    </div>
  )
}
