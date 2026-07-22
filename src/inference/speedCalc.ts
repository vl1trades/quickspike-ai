// Core speed-estimation math from PRD §11.1: known real-world distance
// (typically the volleyball's regulation diameter) converts pixel
// displacement into meters, divided by the elapsed time between two frames.
// Deliberately independent of *how* pixel positions were obtained — manual
// click-to-mark (used by the M0 spike harness) and an automated YOLO
// detector both produce the same `BallSighting` shape.

export interface BallSighting {
  /** Seconds from the start of the clip (e.g. HTMLVideoElement.currentTime). */
  timestampSeconds: number
  pixelX: number
  pixelY: number
}

export interface CalibrationReference {
  /** Two pixel points spanning a known real-world distance in one frame. */
  pointA: { x: number; y: number }
  pointB: { x: number; y: number }
  knownDistanceMeters: number
}

export interface SpeedEstimate {
  speedMetersPerSecond: number
  speedMph: number
  elapsedSeconds: number
  /** 1 / elapsedSeconds — the effective sampling rate the estimate relied on. */
  impliedFrameRate: number
  confidence: 'high' | 'low'
}

const METERS_PER_SECOND_TO_MPH = 2.2369362921

export const REGULATION_VOLLEYBALL_DIAMETER_METERS = 0.21

// Below this implied frame rate, motion blur and inter-frame travel distance
// make a reading unreliable — PRD §7.1/§11.1 call for a visible low-confidence
// label rather than false precision in exactly this situation.
const HIGH_CONFIDENCE_MIN_FRAME_RATE = 120

export function metersPerPixel(reference: CalibrationReference): number {
  const pixelDistance = Math.hypot(
    reference.pointB.x - reference.pointA.x,
    reference.pointB.y - reference.pointA.y,
  )
  if (pixelDistance === 0) {
    throw new Error('Calibration points must not be identical')
  }
  return reference.knownDistanceMeters / pixelDistance
}

export function estimateSpeed(
  sightingA: BallSighting,
  sightingB: BallSighting,
  reference: CalibrationReference,
): SpeedEstimate {
  const elapsedSeconds = Math.abs(sightingB.timestampSeconds - sightingA.timestampSeconds)
  if (elapsedSeconds === 0) {
    throw new Error('Sightings must come from different timestamps')
  }

  const metersPerPx = metersPerPixel(reference)
  const pixelDistance = Math.hypot(
    sightingB.pixelX - sightingA.pixelX,
    sightingB.pixelY - sightingA.pixelY,
  )
  const distanceMeters = pixelDistance * metersPerPx
  const speedMetersPerSecond = distanceMeters / elapsedSeconds
  const impliedFrameRate = 1 / elapsedSeconds

  return {
    speedMetersPerSecond,
    speedMph: speedMetersPerSecond * METERS_PER_SECOND_TO_MPH,
    elapsedSeconds,
    impliedFrameRate,
    confidence: impliedFrameRate >= HIGH_CONFIDENCE_MIN_FRAME_RATE ? 'high' : 'low',
  }
}

/**
 * Averages speed across consecutive sighting pairs in a track rather than
 * just using the two endpoints, smoothing a single noisy detection — the
 * same principle the full pipeline's Kalman filter applies to automated
 * per-frame detections (see docs/plan.md, Ball-Tracking AI section).
 */
export function estimateSpeedFromTrack(
  sightings: BallSighting[],
  reference: CalibrationReference,
): SpeedEstimate {
  if (sightings.length < 2) {
    throw new Error('Need at least two ball sightings to estimate speed')
  }

  const sorted = [...sightings].sort((a, b) => a.timestampSeconds - b.timestampSeconds)
  const pairEstimates: SpeedEstimate[] = []
  for (let i = 1; i < sorted.length; i++) {
    pairEstimates.push(estimateSpeed(sorted[i - 1], sorted[i], reference))
  }

  const avgSpeedMps =
    pairEstimates.reduce((sum, e) => sum + e.speedMetersPerSecond, 0) / pairEstimates.length
  const avgElapsedSeconds =
    pairEstimates.reduce((sum, e) => sum + e.elapsedSeconds, 0) / pairEstimates.length

  return {
    speedMetersPerSecond: avgSpeedMps,
    speedMph: avgSpeedMps * METERS_PER_SECOND_TO_MPH,
    elapsedSeconds: avgElapsedSeconds,
    impliedFrameRate: 1 / avgElapsedSeconds,
    confidence: pairEstimates.every((e) => e.confidence === 'high') ? 'high' : 'low',
  }
}
