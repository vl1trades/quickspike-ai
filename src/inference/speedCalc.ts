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

/**
 * The window-speed distribution behind a peak-speed pick, surfaced because
 * the final number alone can't tell you whether it's trustworthy: a peak
 * chosen from a wide, noisy spread means something different than the same
 * number chosen from a tight cluster. See peakSpeedMetersPerSecond.
 */
export interface PeakWindowStats {
  /** How many sliding-window velocity samples were computed. */
  totalWindows: number
  /** Windows discarded for implying a physically impossible speed (see MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND). */
  rejectedAsImplausible: number
  minMetersPerSecond: number
  medianMetersPerSecond: number
  /** Max among windows actually considered for the peak (i.e. after implausible ones are dropped). */
  maxMetersPerSecond: number
}

export interface SpeedEstimate {
  speedMetersPerSecond: number
  speedMph: number
  elapsedSeconds: number
  /** 1 / elapsedSeconds — the effective sampling rate the estimate relied on. */
  impliedFrameRate: number
  confidence: 'high' | 'low'
  /** Absent for the raw two-point estimateSpeed, which has no windows to report on. */
  peakWindowStats?: PeakWindowStats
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

// Per-axis least-squares velocity for a run of (time, position) samples.
// Position vectors can be any dimension (2D metric points for the pixel path,
// 3D for the depth path), so one helper serves both. Recovers the exact slope
// for collinear (constant-velocity) points.
function fitAxisVelocities(times: number[], positions: number[][]): number[] {
  const meanTime = times.reduce((sum, t) => sum + t, 0) / times.length
  const centered = times.map((t) => t - meanTime)
  const sumSquaredTime = centered.reduce((sum, t) => sum + t * t, 0)
  if (sumSquaredTime === 0) {
    throw new Error('Samples must span more than one timestamp')
  }

  const dims = positions[0].length
  const velocities: number[] = []
  for (let d = 0; d < dims; d++) {
    const meanPos = positions.reduce((sum, p) => sum + p[d], 0) / positions.length
    const numerator = positions.reduce((sum, p, i) => sum + centered[i] * (p[d] - meanPos), 0)
    velocities.push(numerator / sumSquaredTime)
  }
  return velocities
}

// Magnitude of the per-axis fit — the speed the estimators report.
function fitVelocityMagnitude(times: number[], positions: number[][]): number {
  return Math.hypot(...fitAxisVelocities(times, positions))
}

const ROBUST_PEAK_PERCENTILE = 0.9
// Below this many windows there's nothing to reject, so use the plain max.
const MIN_WINDOWS_FOR_PERCENTILE = 5

// Hard ceiling on a single window's speed, independent of the percentile
// filtering below. The fastest spike ever recorded is ~132km/h (36.7 m/s);
// this leaves ~35% headroom above that for genuine elite-level outliers and
// measurement slack, while still catching the failure mode the percentile
// filter can miss: depth-from-box-width (see estimateSpeedFromTrack3D) is
// most sensitive to noise exactly when the ball is closest/fastest, so a
// cluster of bad frames near the true peak can push MORE than 10% of windows
// into implausible territory — enough to survive the percentile cut and get
// reported as the "peak". Real-world testing (see docs/HANDOFF.md) hit this:
// a 204km/h (56.9 m/s) reading from a swing that was, at most, elite-level.
const MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND = 50

// Peak speed across a trajectory, not the whole-track average. "How hard did
// you hit" means the ball's fastest moment right off the hand (what a radar
// gun reports), but a clip also contains the slow windup and the ball
// decelerating/dropping — averaging all of it together systematically
// under-reports the number users care about. This slides a short window
// (3 points where available, so noise is smoothed by a small least-squares
// fit rather than trusting a single raw pair), drops any window whose speed
// is outright physically impossible, and returns a HIGH PERCENTILE of what's
// left rather than the absolute max: single-camera depth is jittery, and the
// true max window is often a noise spike (a lone bad frame read as a huge
// velocity). The 90th percentile still reflects the genuine fast phase while
// discarding the one or two inflated outliers the plausibility cap alone
// doesn't catch. Falls back to max when there are too few windows to have
// outliers to reject.
function peakSpeedMetersPerSecond(
  times: number[],
  positions: number[][],
): { value: number; stats: PeakWindowStats } {
  const n = times.length
  const windowSize = Math.min(3, n)
  const windowSpeeds: number[] = []
  for (let start = 0; start + windowSize <= n; start++) {
    const windowTimes = times.slice(start, start + windowSize)
    const windowPositions = positions.slice(start, start + windowSize)
    windowSpeeds.push(fitVelocityMagnitude(windowTimes, windowPositions))
  }

  if (windowSpeeds.length === 0) {
    return {
      value: 0,
      stats: { totalWindows: 0, rejectedAsImplausible: 0, minMetersPerSecond: 0, medianMetersPerSecond: 0, maxMetersPerSecond: 0 },
    }
  }

  const plausible = windowSpeeds.filter((v) => v <= MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND)
  // If every window looks physically impossible, the plausibility filter has
  // nothing left to work with — falling back to the raw windows is more
  // honest than silently returning 0, and it's what the diagnostics are for.
  const candidates = plausible.length > 0 ? plausible : windowSpeeds
  const sortedCandidates = [...candidates].sort((a, b) => a - b)

  const stats: PeakWindowStats = {
    totalWindows: windowSpeeds.length,
    rejectedAsImplausible: windowSpeeds.length - plausible.length,
    minMetersPerSecond: sortedCandidates[0],
    medianMetersPerSecond: sortedCandidates[Math.floor(sortedCandidates.length / 2)],
    maxMetersPerSecond: sortedCandidates[sortedCandidates.length - 1],
  }

  if (candidates.length < MIN_WINDOWS_FOR_PERCENTILE) {
    return { value: Math.max(...candidates), stats }
  }

  const index = Math.floor(ROBUST_PEAK_PERCENTILE * (sortedCandidates.length - 1))
  return { value: sortedCandidates[index], stats }
}

// Small median filter over a numeric series — removes single-sample spikes
// without smearing the underlying trend the way a mean would. Used to tame
// box-width jitter before it's turned into depth (see estimateSpeedFromTrack3D).
function medianSmooth(values: number[], windowSize = 3): number[] {
  if (values.length < windowSize) return values.slice()
  const half = Math.floor(windowSize / 2)
  return values.map((_, i) => {
    const start = Math.max(0, i - half)
    const end = Math.min(values.length, i + half + 1)
    const window = values.slice(start, end).sort((a, b) => a - b)
    return window[Math.floor(window.length / 2)]
  })
}

function confidenceFromGaps(times: number[]): { avgGap: number; confidence: 'high' | 'low' } {
  const gaps: number[] = []
  for (let i = 1; i < times.length; i++) {
    gaps.push(times[i] - times[i - 1])
  }
  const avgGap = gaps.reduce((sum, g) => sum + g, 0) / gaps.length
  return {
    avgGap,
    confidence: gaps.every((g) => 1 / g >= HIGH_CONFIDENCE_MIN_FRAME_RATE) ? 'high' : 'low',
  }
}

/**
 * Reports the peak speed across a 2D pixel track (see peakSpeedMetersPerSecond
 * for why peak rather than average). Used for the upload path, where there's
 * no camera calibration to do this in true 3D — motion is assumed to be
 * roughly across the frame. `confidence`/`impliedFrameRate` come from how
 * densely the track was sampled, independent of peak-vs-average.
 */
export function estimateSpeedFromTrack(
  sightings: BallSighting[],
  reference: CalibrationReference,
): SpeedEstimate {
  if (sightings.length < 2) {
    throw new Error('Need at least two ball sightings to estimate speed')
  }

  const metersPerPx = metersPerPixel(reference)
  const sorted = [...sightings].sort((a, b) => a.timestampSeconds - b.timestampSeconds)
  const times = sorted.map((s) => s.timestampSeconds)
  const positions = sorted.map((s) => [s.pixelX * metersPerPx, s.pixelY * metersPerPx])

  const { value: speedMetersPerSecond, stats: peakWindowStats } = peakSpeedMetersPerSecond(times, positions)
  const { avgGap, confidence } = confidenceFromGaps(times)

  return {
    speedMetersPerSecond,
    speedMph: speedMetersPerSecond * METERS_PER_SECOND_TO_MPH,
    elapsedSeconds: avgGap,
    impliedFrameRate: 1 / avgGap,
    confidence,
    peakWindowStats,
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
 * 3D counterpart to estimateSpeedFromTrack. Projects every sighting to a 3D
 * position (depth from apparent size) and reports the peak speed across the
 * trajectory (see peakSpeedMetersPerSecond). The short-window least-squares
 * fit matters even more here than in the 2D case: depth-from-apparent-size is
 * inherently noisier than direct pixel tracking (z is inversely proportional
 * to box width, so small box-size measurement error is amplified), and
 * fitting a window is far less sensitive to any single noisy frame than a raw
 * pairwise delta. Correct regardless of travel direction, including
 * toward/away from the camera — which the 2D function cannot do.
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
  const times = sorted.map((s) => s.timestampSeconds)

  // Depth is z ∝ 1/boxWidth, so box-width jitter (motion blur, the ball
  // rotating, loose detections) is the single biggest noise source in the 3D
  // position. Median-smooth the width series first to drop lone spikes before
  // they blow up into large depth (and therefore x/y) errors.
  const smoothedWidths = medianSmooth(sorted.map((s) => s.boxWidthPixels))
  const positions = sorted.map((s, i) => {
    const p = projectTo3D({ ...s, boxWidthPixels: smoothedWidths[i] }, calibration, realDiameterMeters)
    return [p.x, p.y, p.z]
  })

  const { value: speedMetersPerSecond, stats: peakWindowStats } = peakSpeedMetersPerSecond(times, positions)
  const { avgGap, confidence } = confidenceFromGaps(times)

  return {
    speedMetersPerSecond,
    speedMph: speedMetersPerSecond * METERS_PER_SECOND_TO_MPH,
    elapsedSeconds: avgGap,
    impliedFrameRate: 1 / avgGap,
    confidence,
    peakWindowStats,
  }
}

/**
 * How the depth channel behaved across a track. Diagnostic only — nothing
 * here feeds a reported speed.
 *
 * This exists to settle a specific question raised by real drop-test data
 * (docs/HANDOFF.md): five near-identical ~2.2m side-on drops read 13, 16.5,
 * 36.5, 23.5 and 15 km/h — roughly unbiased on average, but a 2.8x spread,
 * with one reading physically impossible for that height. A side-on shot holds
 * the ball at a near-constant distance from the camera, so its TRUE depth
 * velocity is approximately zero. Any depth velocity the estimator computes on
 * such a clip is therefore measurement noise, and because 3D speed is the
 * magnitude ‖(vx, vy, vz)‖, that noise can only inflate the result.
 *
 * `depthVelocityShare` quantifies exactly that: on a clean side-on clip it
 * should sit near 0. If it comes back large, the depth channel is the noise
 * source, and the fix is to stop trusting it when motion is mostly across the
 * frame — not to keep tuning the peak picker.
 */
export interface DepthDiagnostics {
  minDepthMeters: number
  medianDepthMeters: number
  maxDepthMeters: number
  /** (max - min) / median. Near 0 when the ball held a constant distance. */
  relativeDepthSpread: number
  /** |vz| / ‖v‖ from a whole-track fit, 0–1. Near 0 on a true side-on shot. */
  depthVelocityShare: number
}

export function depthDiagnostics(
  sightings: BallSightingWithSize[],
  calibration: CameraCalibration,
  realDiameterMeters: number = REGULATION_VOLLEYBALL_DIAMETER_METERS,
): DepthDiagnostics | null {
  if (sightings.length < 2) return null

  const sorted = [...sightings].sort((a, b) => a.timestampSeconds - b.timestampSeconds)
  const times = sorted.map((s) => s.timestampSeconds)

  // Smoothed the same way estimateSpeedFromTrack3D smooths, so this describes
  // the depth series the estimator actually used rather than a raw one it
  // never saw.
  const smoothedWidths = medianSmooth(sorted.map((s) => s.boxWidthPixels))
  const positions = sorted.map((s, i) => {
    const p = projectTo3D({ ...s, boxWidthPixels: smoothedWidths[i] }, calibration, realDiameterMeters)
    return [p.x, p.y, p.z]
  })

  const depths = positions.map((p) => p[2])
  const sortedDepths = [...depths].sort((a, b) => a - b)
  const medianDepth = sortedDepths[Math.floor(sortedDepths.length / 2)]
  const minDepth = sortedDepths[0]
  const maxDepth = sortedDepths[sortedDepths.length - 1]

  const velocities = fitAxisVelocities(times, positions)
  const magnitude = Math.hypot(...velocities)

  return {
    minDepthMeters: minDepth,
    medianDepthMeters: medianDepth,
    maxDepthMeters: maxDepth,
    relativeDepthSpread: medianDepth === 0 ? 0 : (maxDepth - minDepth) / medianDepth,
    depthVelocityShare: magnitude === 0 ? 0 : Math.abs(velocities[2]) / magnitude,
  }
}

/**
 * How much of the ball's flight was actually tracked, in real-world units.
 * Diagnostic only.
 *
 * Motivates itself from the second drop test (docs/HANDOFF.md): from a taped
 * 1.93m drop (true peak 22.2 km/h) the app read 8.5, 5, 27.4, 15 and 22 km/h.
 * Back-solving h = v²/2g on the four under-reads gives 0.28m, 0.10m, 0.89m and
 * 1.91m — i.e. each looks like the correct speed for a *partial* fall, as if
 * tracking stopped early and the fastest phase near the floor was never seen.
 *
 * That mapping is suggestive but NOT proof: any under-read trivially
 * corresponds to some fraction of the drop, so the pattern could equally be
 * noise. `verticalMeters` settles it directly — on a 1.93m drop a healthy
 * track should report close to 1.93m. If it reports 0.1m, the detector lost
 * the ball after 10cm and no amount of peak-picker tuning will help.
 */
export interface TrackExtent {
  sightingCount: number
  /** Wall-clock seconds between the first and last sighting. */
  spanSeconds: number
  /** Summed point-to-point distance — the path the ball was seen to travel. */
  pathLengthMeters: number
  /** Vertical extent covered. For a drop test, compare against the tape measure. */
  verticalMeters: number
  horizontalMeters: number
}

export function trackExtent(
  sightings: BallSighting[],
  metersPerPx: number,
): TrackExtent | null {
  if (sightings.length < 2) return null

  const sorted = [...sightings].sort((a, b) => a.timestampSeconds - b.timestampSeconds)
  const xs = sorted.map((s) => s.pixelX * metersPerPx)
  const ys = sorted.map((s) => s.pixelY * metersPerPx)

  let pathLengthMeters = 0
  for (let i = 1; i < sorted.length; i++) {
    pathLengthMeters += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
  }

  return {
    sightingCount: sorted.length,
    spanSeconds: sorted[sorted.length - 1].timestampSeconds - sorted[0].timestampSeconds,
    pathLengthMeters,
    verticalMeters: Math.max(...ys) - Math.min(...ys),
    horizontalMeters: Math.max(...xs) - Math.min(...xs),
  }
}
