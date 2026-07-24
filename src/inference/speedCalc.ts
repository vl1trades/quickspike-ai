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

// ---------------------------------------------------------------------------
// 3D speed estimation (single camera, depth from the ball's apparent size)
// ---------------------------------------------------------------------------
// Everything above is 2D: it assumes the ball's distance from the camera
// stays constant, so it only measures motion across the frame. That breaks
// down for a volleyball spike, which — unlike a badminton smash on a small
// court — can travel largely toward or away from the camera; the same real
// speed then produces less pixel displacement, so the 2D math under-reports
// it. Fixing this on a single phone (no second camera for stereo) means
// recovering actual depth per frame, which requires knowing the camera's
// focal length in pixels — not exposed by browser camera APIs, so it comes
// from a one-time calibration measurement instead (see ballDetector.ts
// calibrateFocalLength and the Record screen's calibration step).

export interface Position3D {
  x: number
  y: number
  z: number
}

export interface CameraCalibration {
  focalLengthPx: number
  principalPointX: number
  principalPointY: number
}

export interface BallSightingWithSize extends BallSighting {
  boxWidthPixels: number
}

/**
 * Pinhole-camera focal length from a single frame where the ball's real
 * distance from the camera is known. A fixed real-world size projects to
 * `apparentWidthPx = realDiameterMeters * focalLengthPx / knownDistanceMeters`
 * at any distance — solving for focalLengthPx is the one-time calibration
 * step a single camera needs before it can turn box width into depth.
 */
export function estimateFocalLengthPixels(
  apparentWidthPx: number,
  knownDistanceMeters: number,
  realDiameterMeters: number = REGULATION_VOLLEYBALL_DIAMETER_METERS,
): number {
  if (apparentWidthPx <= 0) {
    throw new Error('apparentWidthPx must be positive')
  }
  return (apparentWidthPx * knownDistanceMeters) / realDiameterMeters
}

/**
 * Converts a detected sighting into a 3D position relative to the camera:
 * apparent box width gives depth (bigger box = closer), and similar
 * triangles at that depth give the lateral (x, y) offset. This is what lets
 * speed be measured correctly regardless of travel direction, including
 * toward/away from the camera — which the 2D functions above cannot do.
 */
function projectTo3D(
  sighting: BallSightingWithSize,
  calibration: CameraCalibration,
  realDiameterMeters: number,
): Position3D {
  if (sighting.boxWidthPixels <= 0) {
    throw new Error('boxWidthPixels must be positive')
  }
  const z = (realDiameterMeters * calibration.focalLengthPx) / sighting.boxWidthPixels
  const x = ((sighting.pixelX - calibration.principalPointX) * z) / calibration.focalLengthPx
  const y = ((sighting.pixelY - calibration.principalPointY) * z) / calibration.focalLengthPx
  return { x, y, z }
}

/**
 * 3D counterpart to estimateSpeedFromTrack. Rather than averaging pairwise
 * frame-to-frame deltas, this fits one linear trajectory —
 * position(t) = mean position + velocity * (t - mean time) — across every
 * sighting jointly via ordinary least squares. That matters more here than
 * in the 2D case: depth-from-apparent-size is inherently noisier than
 * direct pixel tracking (z is inversely proportional to box width, so small
 * box-size measurement error is amplified), and a joint fit is far less
 * sensitive to any single noisy frame than pairwise deltas. Reduces to the
 * exact two-point result when there are only two sightings.
 */
export function estimateSpeedFromTrack3D(
  sightings: BallSightingWithSize[],
  calibration: CameraCalibration,
  realDiameterMeters: number = REGULATION_VOLLEYBALL_DIAMETER_METERS,
): SpeedEstimate {
  if (sightings.length < 2) {
    throw new Error('Need at least two ball sightings to estimate speed')
  }

  const sorted = [...sightings].sort((a, b) => a.timestampSeconds - b.timestampSeconds)
  const positions = sorted.map((s) => projectTo3D(s, calibration, realDiameterMeters))
  const times = sorted.map((s) => s.timestampSeconds)

  const meanTime = times.reduce((sum, t) => sum + t, 0) / times.length
  const centeredTimes = times.map((t) => t - meanTime)
  const sumSquaredTime = centeredTimes.reduce((sum, t) => sum + t * t, 0)
  if (sumSquaredTime === 0) {
    throw new Error('Sightings must span more than one timestamp')
  }

  const velocity: Position3D = { x: 0, y: 0, z: 0 }
  for (const axis of ['x', 'y', 'z'] as const) {
    const meanValue = positions.reduce((sum, p) => sum + p[axis], 0) / positions.length
    const numerator = positions.reduce((sum, p, i) => sum + centeredTimes[i] * (p[axis] - meanValue), 0)
    velocity[axis] = numerator / sumSquaredTime
  }

  const speedMetersPerSecond = Math.hypot(velocity.x, velocity.y, velocity.z)

  // Same "sampling density" confidence signal as estimateSpeedFromTrack,
  // computed from consecutive-timestamp gaps rather than a single pairwise
  // elapsed time.
  const gaps: number[] = []
  for (let i = 1; i < times.length; i++) {
    gaps.push(times[i] - times[i - 1])
  }
  const avgGap = gaps.reduce((sum, g) => sum + g, 0) / gaps.length

  return {
    speedMetersPerSecond,
    speedMph: speedMetersPerSecond * METERS_PER_SECOND_TO_MPH,
    elapsedSeconds: avgGap,
    impliedFrameRate: 1 / avgGap,
    confidence: gaps.every((g) => 1 / g >= HIGH_CONFIDENCE_MIN_FRAME_RATE) ? 'high' : 'low',
  }
}
