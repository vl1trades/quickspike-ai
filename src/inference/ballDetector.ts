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
  estimateSpeedFromTrack,
  type BallSighting,
  type CalibrationReference,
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

interface RawDetection {
  timestampSeconds: number
  pixelX: number
  pixelY: number
  confidence: number
  boxWidthPixels: number
}

export interface DetectedTrack {
  sightings: BallSighting[]
  calibration: CalibrationReference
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
  const detections: RawDetection[] = []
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
        confidence: best.conf,
        boxWidthPixels: best.x2 - best.x1,
      })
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

  // Calibrate from the most confident detection's box width instead of
  // asking the user to tap the ball's edges — the detector already draws a
  // box around it, so its width doubles as the known-diameter reference.
  const mostConfident = [...detections].sort((a, b) => b.confidence - a.confidence)[0]
  const calibration: CalibrationReference = {
    pointA: { x: 0, y: 0 },
    pointB: { x: mostConfident.boxWidthPixels, y: 0 },
    knownDistanceMeters: REGULATION_VOLLEYBALL_DIAMETER_METERS,
  }

  const sightings: BallSighting[] = detections.map((d) => ({
    timestampSeconds: d.timestampSeconds,
    pixelX: d.pixelX,
    pixelY: d.pixelY,
  }))

  return { track: { sightings, calibration }, diagnostics }
}

export interface EstimateFromClipResult {
  estimate: SpeedEstimate | null
  diagnostics: DetectionDiagnostics
}

export async function estimateSpeedFromClip(
  clip: LoadedClip,
  frameRateHint: number,
): Promise<EstimateFromClipResult> {
  const { track, diagnostics } = await detectBallTrack(clip, frameRateHint)
  if (!track) return { estimate: null, diagnostics }
  return { estimate: estimateSpeedFromTrack(track.sightings, track.calibration), diagnostics }
}
