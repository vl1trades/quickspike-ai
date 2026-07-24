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
import { drawFrameToCanvas, seekToTimestamp, type LoadedClip } from '../capture/frameExtractor'
import {
  REGULATION_VOLLEYBALL_DIAMETER_METERS,
  estimateFocalLengthPixels,
  estimateSpeedFromTrack,
  estimateSpeedFromTrack3D,
  type BallSighting,
  type BallSightingWithSize,
  type CalibrationReference,
  type CameraCalibration,
  type SpeedEstimate,
} from './speedCalc'

const MODEL_URL = '/models/ball-detector.tflite'
const MIN_DETECTION_CONFIDENCE = 0.4
// Bounds inference cost on long/high-fps clips — generous for a single
// serve/spike swing, but not unlimited. A clip longer than this only gets
// analyzed for its first MAX_FRAMES_TO_SCAN frames at the recorded frame
// rate; a smarter "find the swing window first" pass is a future refinement.
const MAX_FRAMES_TO_SCAN = 240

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

// Runs one detection pass against a single captured frame where the ball is
// held at a known distance, and backs out the camera's focal length from
// the detected box width. This is the one-time calibration step live
// recording needs before speed can be computed in 3D (see speedCalc.ts) —
// browsers don't expose camera intrinsics directly, so there's no other way
// to get this number. Returns null if nothing confident was detected in
// that frame (caller should let the user retry, not guess a focal length).
export async function calibrateFocalLength(
  canvas: HTMLCanvasElement,
  knownDistanceMeters: number,
): Promise<number | null> {
  const model = await getModel()
  const results = await model.predict(canvas)
  const best = (results.boxes ?? [])
    .filter((box) => box.conf >= MIN_DETECTION_CONFIDENCE)
    .sort((a, b) => b.conf - a.conf)[0]
  if (!best) return null
  return estimateFocalLengthPixels(best.x2 - best.x1, knownDistanceMeters)
}

export interface DetectedTrack {
  sightingsWithSize: BallSightingWithSize[]
  // 2D fallback calibration reference, built from the most confident
  // detection's box width — used when no live CameraCalibration (focal
  // length) is available, e.g. for uploaded files (see estimateSpeedFromClip).
  fallbackCalibration2D: CalibrationReference
}

export interface DetectionDiagnostics {
  framesScanned: number
  detectionsFound: number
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

export async function detectBallTrack(
  clip: LoadedClip,
  frameRateHint: number,
): Promise<DetectBallTrackResult> {
  let model: Awaited<ReturnType<typeof getModel>>
  try {
    model = await getModel()
  } catch (err) {
    return {
      track: null,
      diagnostics: {
        framesScanned: 0,
        detectionsFound: 0,
        maxConfidenceSeen: 0,
        modelLoadError: err instanceof Error ? err.message : 'Could not load the detection model',
      },
    }
  }

  const canvas = document.createElement('canvas')
  const stepSeconds = 1 / frameRateHint
  const detections: BallSightingWithSize[] = []
  const confidences: number[] = []
  let maxConfidenceSeen = 0

  let t = 0
  let frameCount = 0
  while (t <= clip.durationSeconds && frameCount < MAX_FRAMES_TO_SCAN) {
    await seekToTimestamp(clip.video, t)
    drawFrameToCanvas(clip.video, canvas)

    const results = await model.predict(canvas)
    const boxes = results.boxes ?? []
    for (const box of boxes) {
      if (box.conf > maxConfidenceSeen) maxConfidenceSeen = box.conf
    }

    const best = boxes.filter((box) => box.conf >= MIN_DETECTION_CONFIDENCE).sort((a, b) => b.conf - a.conf)[0]
    if (best) {
      detections.push({
        timestampSeconds: t,
        pixelX: (best.x1 + best.x2) / 2,
        pixelY: (best.y1 + best.y2) / 2,
        boxWidthPixels: best.x2 - best.x1,
      })
      confidences.push(best.conf)
    }

    t += stepSeconds
    frameCount += 1
  }

  const diagnostics: DetectionDiagnostics = {
    framesScanned: frameCount,
    detectionsFound: detections.length,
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

export interface EstimateFromClipResult {
  estimate: SpeedEstimate | null
  diagnostics: DetectionDiagnostics
}

// With a `calibration` (live recording, post focal-length calibration):
// computes true 3D speed via estimateSpeedFromTrack3D, correctly handling
// motion toward/away from the camera. Without one (uploaded files, where
// there's no live camera to calibrate against): falls back to the original
// 2D pixel-displacement math, calibrated from the ball's own box width.
export async function estimateSpeedFromClip(
  clip: LoadedClip,
  frameRateHint: number,
  calibration?: CameraCalibration,
): Promise<EstimateFromClipResult> {
  const { track, diagnostics } = await detectBallTrack(clip, frameRateHint)
  if (!track) return { estimate: null, diagnostics }

  if (calibration) {
    return {
      estimate: estimateSpeedFromTrack3D(track.sightingsWithSize, calibration),
      diagnostics,
    }
  }

  const sightings: BallSighting[] = track.sightingsWithSize.map(({ timestampSeconds, pixelX, pixelY }) => ({
    timestampSeconds,
    pixelX,
    pixelY,
  }))
  return {
    estimate: estimateSpeedFromTrack(sightings, track.fallbackCalibration2D),
    diagnostics,
  }
}
