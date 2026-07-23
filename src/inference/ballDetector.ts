// Automated ball detection via the custom-trained model in
// training/train_ball_detector.ipynb (mAP50 0.993 on held-out validation),
// replacing manual tap-to-mark as the primary path in Record.tsx. Produces
// the same BallSighting[] shape BallMarker does, so speedCalc.ts
// (estimateSpeedFromTrack) doesn't need to know or care which one produced
// them — this was the explicit design goal in docs/plan.md.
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
// likely already warm by the time the user finishes recording a swing.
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

export async function detectBallTrack(
  clip: LoadedClip,
  frameRateHint: number,
): Promise<DetectedTrack | null> {
  const model = await getModel()
  const canvas = document.createElement('canvas')
  const stepSeconds = 1 / frameRateHint
  const detections: RawDetection[] = []

  let t = 0
  let frameCount = 0
  while (t <= clip.durationSeconds && frameCount < MAX_FRAMES_TO_SCAN) {
    await seekToTimestamp(clip.video, t)
    drawFrameToCanvas(clip.video, canvas)

    const results = await model.predict(canvas)
    const best = (results.boxes ?? [])
      .filter((box) => box.conf >= MIN_DETECTION_CONFIDENCE)
      .sort((a, b) => b.conf - a.conf)[0]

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

  if (detections.length < 2) return null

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

  return { sightings, calibration }
}

export async function estimateSpeedFromClip(
  clip: LoadedClip,
  frameRateHint: number,
): Promise<SpeedEstimate | null> {
  const track = await detectBallTrack(clip, frameRateHint)
  if (!track) return null
  return estimateSpeedFromTrack(track.sightings, track.calibration)
}
