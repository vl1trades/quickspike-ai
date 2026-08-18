// Automated ball detection via the custom-trained model in
// training/train_ball_detector.ipynb (v2: mAP50 0.962 on held-out
// validation), the *only* path to a speed estimate in Record.tsx — there is
// no manual fallback, so a failed detection is a dead end for that attempt
// rather than a degraded-but-working path. That makes the diagnostics this
// module returns on failure load-bearing: they're what makes a failure
// debuggable instead of just "it didn't work."
//
// Model format note: Ultralytics deprecated direct TF.js export in favor of
// LiteRT (.tflite) mid-project. @ultralytics/yolo picks the right backend
// (LiteRT.js for .tflite, ONNX Runtime Web for .onnx) automatically from the
// file extension — see training/README.md for the full story.
import { YOLO } from '@ultralytics/yolo'
import {
  drawFrameToCanvas,
  measureTimelineFrameRate,
  seekToTimestamp,
  type LoadedClip,
  type VideoFrameMetadata,
  type VideoWithFrameCallback,
} from '../capture/frameExtractor'
import { slowMotionTimeScale } from './timeScale'
import {
  REGULATION_VOLLEYBALL_DIAMETER_METERS,
  depthDiagnostics,
  estimateFocalLengthPixels,
  metersPerPixel,
  trackExtent,
  estimateSpeedFromTrack,
  estimateSpeedFromTrack3D,
  type BallSighting,
  type BallSightingWithSize,
  type CalibrationReference,
  type CameraCalibration,
  type DepthDiagnostics,
  type SpeedEstimate,
  type TrackExtent,
} from './speedCalc'

const MODEL_URL = '/models/ball-detector.tflite'
const MIN_DETECTION_CONFIDENCE = 0.4
// Bounds inference cost on long/high-fps clips — generous for a single
// serve/spike swing, but not unlimited. A clip longer than this only gets
// analyzed for its first MAX_FRAMES_TO_SCAN frames at the recorded frame
// rate; a smarter "find the swing window first" pass is a future refinement.
const MAX_FRAMES_TO_SCAN = 240
// Fraction of real-time to play the clip during analysis (see the rVFC scan
// loop). Slower playback = more frames get inference run on them = denser
// sampling of the fast flight.
const PLAYBACK_RATE_FOR_ANALYSIS = 0.25

let modelPromise: ReturnType<typeof YOLO.load> | null = null

function getModel() {
  if (!modelPromise) {
    // The .tflite backend's JS module (@litertjs/core) is resolved via an
    // import map in index.html pointing at a vendored bundle — without it the
    // library's bundler-hidden dynamic import fails and detection never runs.
    // The LiteRT *wasm* still loads from the library's default jsDelivr CDN
    // for now; self-hosting it (for offline/CSP) is a documented follow-up
    // (see docs/plan.md), deferred to avoid committing ~38MB of wasm variants.
    modelPromise = YOLO.load(MODEL_URL)
  }
  return modelPromise
}

// Kicks off model loading as soon as the Record screen mounts, so it's
// likely already warm by the time the user finishes recording (or picks) a
// clip.
export function preloadBallDetector(): void {
  void getModel()
}

const CALIBRATION_SAMPLE_COUNT = 8
const CALIBRATION_SAMPLE_INTERVAL_MS = 120

export interface CalibrationResult {
  focalLengthPx: number
  framesDetected: number
  framesSampled: number
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// Backs out the camera's focal length from the ball's apparent size while
// it's held at a known distance — the one-time step live recording needs
// before speed can be computed in 3D (see speedCalc.ts), since browsers
// don't expose camera intrinsics. Samples several frames over ~1s from the
// live preview and returns the MEDIAN focal length rather than trusting a
// single snapshot: one noisy detection would otherwise miscalibrate the
// entire depth scale (and every subsequent speed reading) proportionally.
// `framesDetected` lets the caller show how solid the calibration was and
// prompt a retry on a weak one. Returns null only if nothing was detected
// in any sampled frame.
export async function calibrateFocalLength(
  video: HTMLVideoElement,
  knownDistanceMeters: number,
): Promise<CalibrationResult | null> {
  const model = await getModel()
  const canvas = document.createElement('canvas')
  const focalLengths: number[] = []

  for (let i = 0; i < CALIBRATION_SAMPLE_COUNT; i++) {
    drawFrameToCanvas(video, canvas)
    const results = await model.predict(canvas)
    const best = (results.boxes ?? [])
      .filter((box) => box.conf >= MIN_DETECTION_CONFIDENCE)
      .sort((a, b) => b.conf - a.conf)[0]
    if (best) {
      focalLengths.push(estimateFocalLengthPixels(best.x2 - best.x1, knownDistanceMeters))
    }
    if (i < CALIBRATION_SAMPLE_COUNT - 1) await delay(CALIBRATION_SAMPLE_INTERVAL_MS)
  }

  if (focalLengths.length === 0) return null

  focalLengths.sort((a, b) => a - b)
  const mid = Math.floor(focalLengths.length / 2)
  const median =
    focalLengths.length % 2 === 0 ? (focalLengths[mid - 1] + focalLengths[mid]) / 2 : focalLengths[mid]

  return {
    focalLengthPx: median,
    framesDetected: focalLengths.length,
    framesSampled: CALIBRATION_SAMPLE_COUNT,
  }
}

export interface DetectedTrack {
  sightingsWithSize: BallSightingWithSize[]
  // 2D fallback calibration reference, built from the most confident
  // detection's box width — used when no live CameraCalibration (focal
  // length) is available, e.g. for uploaded files (see estimateSpeedFromClip).
  fallbackCalibration2D: CalibrationReference
}

// How the clip's own timeline was mapped onto real elapsed time. Surfaced
// because it silently scales every speed the app reports: if a Slo-Mo clip's
// timeline rate is misread, the number is wrong by that exact factor and
// nothing else in the pipeline would show it. See inference/timeScale.ts.
export interface ClipTiming {
  /** Measured from the clip; null when it couldn't be measured. */
  measuredTimelineFrameRate: number | null
  /** Whichever rate was actually used — measured, or the caller's fallback. */
  timelineFrameRate: number
  /** Rate the footage was shot at, as declared by the caller. */
  captureFrameRate: number
  /** Multiplier applied to every timestamp. 1 means no correction. */
  timeScale: number
}

export interface DetectionDiagnostics {
  framesScanned: number
  detectionsFound: number
  timing: ClipTiming
  // Highest confidence seen across every scanned frame, even ones that
  // didn't clear MIN_DETECTION_CONFIDENCE — this is what tells apart "the
  // model saw something faint and got filtered out" (tune the threshold)
  // from "the model saw nothing at all" (wrong angle, bad footage, or a
  // real bug) when a clip comes back with zero usable sightings.
  maxConfidenceSeen: number
  modelLoadError: string | null
}

export interface DetectBallTrackResult {
  track: DetectedTrack | null
  diagnostics: DetectionDiagnostics
}

export interface ClipAnalysisOptions {
  /**
   * The rate the footage was actually shot at — 240 for iPhone Slo-Mo, 30 for
   * ordinary video. Together with the clip's measured timeline rate this
   * undoes baked-in slow motion (see inference/timeScale.ts); when the two
   * match, nothing is corrected.
   */
  captureFrameRate: number
  /**
   * Timeline rate to assume when it can't be measured (no
   * requestVideoFrameCallback), where it also sets the seek step size.
   */
  timelineFrameRateFallback: number
}

export async function detectBallTrack(
  clip: LoadedClip,
  options: ClipAnalysisOptions,
): Promise<DetectBallTrackResult> {
  const { captureFrameRate, timelineFrameRateFallback } = options

  let model: Awaited<ReturnType<typeof getModel>>
  try {
    model = await getModel()
  } catch (err) {
    return {
      track: null,
      diagnostics: {
        framesScanned: 0,
        detectionsFound: 0,
        timing: {
          measuredTimelineFrameRate: null,
          timelineFrameRate: timelineFrameRateFallback,
          captureFrameRate,
          timeScale: slowMotionTimeScale(timelineFrameRateFallback, captureFrameRate),
        },
        maxConfidenceSeen: 0,
        modelLoadError: err instanceof Error ? err.message : 'Could not load the detection model',
      },
    }
  }

  // Measure before scanning: the scan's own frame timestamps can't be used
  // for this, because inference is far slower than playback and drops most
  // frames — the gaps it sees reflect how fast the model runs, not how fast
  // the clip's timeline advances.
  const measuredTimelineFrameRate = await measureTimelineFrameRate(clip)
  const timelineFrameRate = measuredTimelineFrameRate ?? timelineFrameRateFallback
  const timeScale = slowMotionTimeScale(timelineFrameRate, captureFrameRate)
  const timing: ClipTiming = {
    measuredTimelineFrameRate,
    timelineFrameRate,
    captureFrameRate,
    timeScale,
  }

  const canvas = document.createElement('canvas')
  const detections: BallSightingWithSize[] = []
  const confidences: number[] = []
  let maxConfidenceSeen = 0
  let framesScanned = 0

  // Shared per-frame work: draw the current video frame, detect, record.
  // Timestamps are stored in REAL seconds, not the clip's own timeline —
  // everything downstream divides by them, so the correction has to happen
  // here rather than being left for the speed math to know about.
  const processFrame = async (mediaTimeSeconds: number) => {
    drawFrameToCanvas(clip.video, canvas)
    const results = await model.predict(canvas)
    const boxes = results.boxes ?? []
    for (const box of boxes) {
      if (box.conf > maxConfidenceSeen) maxConfidenceSeen = box.conf
    }
    const best = boxes.filter((box) => box.conf >= MIN_DETECTION_CONFIDENCE).sort((a, b) => b.conf - a.conf)[0]
    if (best) {
      detections.push({
        timestampSeconds: mediaTimeSeconds * timeScale,
        pixelX: (best.x1 + best.x2) / 2,
        pixelY: (best.y1 + best.y2) / 2,
        boxWidthPixels: best.x2 - best.x1,
      })
      confidences.push(best.conf)
    }
    framesScanned += 1
  }

  const video = clip.video as VideoWithFrameCallback
  const requestVideoFrameCallback = video.requestVideoFrameCallback?.bind(video)

  if (requestVideoFrameCallback) {
    // Primary path: play the clip and grab frames as they're presented via
    // requestVideoFrameCallback. No seeking and no dependence on the clip's
    // reported duration — both of which are unreliable for MediaRecorder
    // blobs on iOS/WebKit, which is what made an iPhone recording scan only
    // a single frame. `metadata.mediaTime` is each frame's exact presentation
    // time, so timestamps stay accurate even though we only sample as fast as
    // inference keeps up (missing some frames is fine — the speed math needs
    // a well-timed trajectory, not every frame).
    await new Promise<void>((resolve) => {
      let finished = false
      const finish = () => {
        if (finished) return
        finished = true
        video.pause()
        resolve()
      }
      const onFrame = (_now: number, metadata: VideoFrameMetadata) => {
        if (finished) return
        if (framesScanned >= MAX_FRAMES_TO_SCAN) {
          finish()
          return
        }
        void processFrame(metadata.mediaTime).then(() => {
          if (finished) return
          if (video.ended) finish()
          else requestVideoFrameCallback(onFrame)
        })
      }
      video.onended = finish
      video.muted = true
      video.currentTime = 0
      // Play slower than real time so inference can run on (close to) every
      // presented frame instead of dropping most of them. The fast flight of
      // a spike lasts only ~0.1-0.2s; at 1x we caught 1-2 frames of it and
      // often missed the true peak. mediaTime stays the real per-frame
      // timestamp, so only the wall-clock analysis time grows (~4x).
      video.playbackRate = PLAYBACK_RATE_FOR_ANALYSIS
      video.play().then(() => requestVideoFrameCallback(onFrame)).catch(finish)
    })
  } else {
    // Fallback for browsers without requestVideoFrameCallback: step by
    // seeking against the reported duration (reliable on desktop Chrome).
    // Steps are in timeline seconds — processFrame converts to real time.
    const stepSeconds = 1 / timelineFrameRate
    let t = 0
    while (t <= clip.durationSeconds && framesScanned < MAX_FRAMES_TO_SCAN) {
      await seekToTimestamp(clip.video, t)
      await processFrame(t)
      t += stepSeconds
    }
  }

  const diagnostics: DetectionDiagnostics = {
    framesScanned,
    detectionsFound: detections.length,
    timing,
    maxConfidenceSeen,
    modelLoadError: null,
  }

  if (detections.length < 2) {
    return { track: null, diagnostics }
  }

  // 2D fallback reference, calibrated from the most confident detection's
  // box width — only used by estimateSpeedFromClip when the caller has no
  // live CameraCalibration to do this properly in 3D.
  let bestIndex = 0
  for (let i = 1; i < confidences.length; i++) {
    if (confidences[i] > confidences[bestIndex]) bestIndex = i
  }
  const fallbackCalibration2D: CalibrationReference = {
    pointA: { x: 0, y: 0 },
    pointB: { x: detections[bestIndex].boxWidthPixels, y: 0 },
    knownDistanceMeters: REGULATION_VOLLEYBALL_DIAMETER_METERS,
  }

  return { track: { sightingsWithSize: detections, fallbackCalibration2D }, diagnostics }
}

export type EstimatorMethod = '2d' | '3d'

/**
 * Both estimators run against the same track, for diagnosis.
 *
 * `primary` is the only value that is ever submitted or displayed as the
 * user's speed — the selection rule is unchanged. `alternate` is the other
 * estimator on the identical sighting list, computed purely so the two can be
 * compared on real footage.
 *
 * Motivation, in short: drop-test data (docs/HANDOFF.md) showed the live 3D
 * path is roughly unbiased but wildly imprecise — a 2.8x spread across five
 * near-identical side-on drops. A side-on shot has almost no true depth
 * motion, so if 2D comes back tight on the same clips where 3D scatters, the
 * depth channel is the noise source. That's a measurement, not a guess, and it
 * decides whether the fix belongs in the depth projection or upstream in
 * detection/timing.
 */
export interface EstimatorComparison {
  primaryMethod: EstimatorMethod
  alternate: SpeedEstimate | null
  alternateMethod: EstimatorMethod | null
  /** Null when no calibration was available, so no 3D estimate ran. */
  depth: DepthDiagnostics | null
  /**
   * How much of the flight was actually seen. On a drop test this is the
   * number to check first: compare `verticalMeters` against the tape measure.
   * A track covering a fraction of the real drop means the fast phase near
   * the floor was never observed, which no peak-picker change can recover.
   */
  extent: TrackExtent | null
}

export interface EstimateFromClipResult {
  estimate: SpeedEstimate | null
  diagnostics: DetectionDiagnostics
  /** Absent when detection failed outright (no track to compare on). */
  comparison?: EstimatorComparison
}

// With a `calibration` (live recording, post focal-length calibration):
// computes true 3D speed via estimateSpeedFromTrack3D, correctly handling
// motion toward/away from the camera. Without one (uploaded files, where
// there's no live camera to calibrate against): falls back to the original
// 2D pixel-displacement math, calibrated from the ball's own box width.
//
// Both are now computed whenever the inputs for both exist; which one is
// *returned as the estimate* is unchanged. See EstimatorComparison.
export async function estimateSpeedFromClip(
  clip: LoadedClip,
  options: ClipAnalysisOptions,
  calibration?: CameraCalibration,
): Promise<EstimateFromClipResult> {
  const { track, diagnostics } = await detectBallTrack(clip, options)
  if (!track) return { estimate: null, diagnostics }

  const sightings: BallSighting[] = track.sightingsWithSize.map(({ timestampSeconds, pixelX, pixelY }) => ({
    timestampSeconds,
    pixelX,
    pixelY,
  }))

  // The 2D estimate is always computable: its scale reference comes from the
  // ball's own box width, which detection already produced.
  const estimate2D = estimateSpeedFromTrack(sightings, track.fallbackCalibration2D)
  const extent = trackExtent(sightings, metersPerPixel(track.fallbackCalibration2D))

  if (calibration) {
    return {
      estimate: estimateSpeedFromTrack3D(track.sightingsWithSize, calibration),
      diagnostics,
      comparison: {
        primaryMethod: '3d',
        alternate: estimate2D,
        alternateMethod: '2d',
        depth: depthDiagnostics(track.sightingsWithSize, calibration),
        extent,
      },
    }
  }

  return {
    estimate: estimate2D,
    diagnostics,
    // No calibration means no focal length, so there is no 3D estimate to
    // compare against — an uploaded clip genuinely only has one path.
    comparison: { primaryMethod: '2d', alternate: null, alternateMethod: null, depth: null, extent },
  }
}
