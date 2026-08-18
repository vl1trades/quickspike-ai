import { describe, expect, it } from 'vitest'
import {
  REGULATION_VOLLEYBALL_DIAMETER_METERS,
  depthDiagnostics,
  estimateFocalLengthPixels,
  estimateSpeed,
  estimateSpeedFromTrack,
  estimateSpeedFromTrack3D,
  metersPerPixel,
  trackExtent,
  type BallSightingWithSize,
  type CameraCalibration,
  type Position3D,
} from './speedCalc'

// Ball appears 50px wide in frame -> 0.21m / 50px meters-per-pixel scale.
const reference = {
  pointA: { x: 100, y: 100 },
  pointB: { x: 150, y: 100 },
  knownDistanceMeters: REGULATION_VOLLEYBALL_DIAMETER_METERS,
}

describe('metersPerPixel', () => {
  it('derives scale from a calibration reference', () => {
    expect(metersPerPixel(reference)).toBeCloseTo(0.21 / 50, 6)
  })

  it('throws when calibration points are identical', () => {
    expect(() =>
      metersPerPixel({ pointA: { x: 0, y: 0 }, pointB: { x: 0, y: 0 }, knownDistanceMeters: 1 }),
    ).toThrow()
  })
})

describe('estimateSpeed', () => {
  it('reproduces the PRD illustrative example: ~80mph serve at 240fps', () => {
    // PRD §11.1: an 80mph (~35.8 m/s) serve travels ~15cm between frames at 240fps.
    const metersPerPx = 0.21 / 50
    const travelMeters = 0.149
    const travelPixels = travelMeters / metersPerPx

    const sightingA = { timestampSeconds: 0, pixelX: 0, pixelY: 0 }
    const sightingB = { timestampSeconds: 1 / 240, pixelX: travelPixels, pixelY: 0 }

    const result = estimateSpeed(sightingA, sightingB, reference)

    expect(result.speedMph).toBeCloseTo(80, 0)
    expect(result.confidence).toBe('high')
  })

  it('flags low frame rate as low confidence', () => {
    const sightingA = { timestampSeconds: 0, pixelX: 0, pixelY: 0 }
    // 30fps -> well below the 120fps high-confidence floor.
    const sightingB = { timestampSeconds: 1 / 30, pixelX: 50, pixelY: 0 }

    const result = estimateSpeed(sightingA, sightingB, reference)

    expect(result.confidence).toBe('low')
  })

  it('computes displacement diagonally via hypot, not axis-aligned distance', () => {
    const sightingA = { timestampSeconds: 0, pixelX: 0, pixelY: 0 }
    const sightingB = { timestampSeconds: 1, pixelX: 30, pixelY: 40 } // 3-4-5 triangle -> 50px
    const metersPerPx = metersPerPixel(reference)

    const result = estimateSpeed(sightingA, sightingB, reference)

    expect(result.speedMetersPerSecond).toBeCloseTo(50 * metersPerPx, 6)
  })

  it('throws when sightings share a timestamp', () => {
    const sighting = { timestampSeconds: 1, pixelX: 0, pixelY: 0 }
    expect(() => estimateSpeed(sighting, { ...sighting, pixelX: 10 }, reference)).toThrow()
  })
})

describe('estimateSpeedFromTrack', () => {
  it('averages consecutive-pair speeds across a multi-point track', () => {
    const metersPerPx = metersPerPixel(reference)
    const sightings = [
      { timestampSeconds: 0, pixelX: 0, pixelY: 0 },
      { timestampSeconds: 1 / 240, pixelX: 10, pixelY: 0 },
      { timestampSeconds: 2 / 240, pixelX: 20, pixelY: 0 },
      { timestampSeconds: 3 / 240, pixelX: 30, pixelY: 0 },
    ]

    const result = estimateSpeedFromTrack(sightings, reference)
    const expectedMps = 10 * metersPerPx * 240

    expect(result.speedMetersPerSecond).toBeCloseTo(expectedMps, 6)
    expect(result.confidence).toBe('high')
  })

  it('is low confidence if any consecutive pair drops below the frame-rate floor', () => {
    const sightings = [
      { timestampSeconds: 0, pixelX: 0, pixelY: 0 },
      { timestampSeconds: 1 / 240, pixelX: 10, pixelY: 0 },
      { timestampSeconds: 1 / 240 + 1 / 20, pixelX: 20, pixelY: 0 }, // big gap: dropped frames
    ]

    const result = estimateSpeedFromTrack(sightings, reference)

    expect(result.confidence).toBe('low')
  })

  it('reports the peak (fast) segment, not the whole-track average', () => {
    // A spike clip in miniature: slow windup (2px/frame) then fast flight
    // (30px/frame). The old whole-track average would report something in
    // between and under-sell the hit; peak must surface the fast segment.
    const metersPerPx = metersPerPixel(reference)
    const dt = 1 / 240
    const sightings = [
      { timestampSeconds: 0, pixelX: 0, pixelY: 0 },
      { timestampSeconds: 1 * dt, pixelX: 2, pixelY: 0 }, // windup
      { timestampSeconds: 2 * dt, pixelX: 4, pixelY: 0 }, // windup
      { timestampSeconds: 3 * dt, pixelX: 34, pixelY: 0 }, // contact -> flight
      { timestampSeconds: 4 * dt, pixelX: 64, pixelY: 0 }, // flight
      { timestampSeconds: 5 * dt, pixelX: 94, pixelY: 0 }, // flight
    ]

    const result = estimateSpeedFromTrack(sightings, reference)

    const fastSegmentMps = 30 * metersPerPx * 240
    const wholeTrackAvgMps = ((94 - 0) / 5) * metersPerPx * 240
    expect(result.speedMetersPerSecond).toBeCloseTo(fastSegmentMps, 6)
    expect(result.speedMetersPerSecond).toBeGreaterThan(wholeTrackAvgMps)
  })

  it('throws with fewer than two sightings', () => {
    expect(() => estimateSpeedFromTrack([{ timestampSeconds: 0, pixelX: 0, pixelY: 0 }], reference)).toThrow()
  })

  it('rejects a window implying a physically impossible speed instead of reporting it as the peak', () => {
    // Real-world testing (docs/HANDOFF.md) produced a 204km/h (56.9 m/s)
    // reading from a swing that was, at most, elite-level (~132km/h world
    // record) — a spurious detection landing far off should be discarded
    // outright, not just outvoted by the percentile filter.
    const metersPerPx = metersPerPixel(reference)
    const dt = 1 / 240
    const steadyPx = 10 // ~10 m/s at 240fps — comfortably real
    const spuriousJumpPx = 6000 // implies ~6000 m/s — impossible
    const sightings = [
      { timestampSeconds: 0, pixelX: 0, pixelY: 0 },
      { timestampSeconds: dt, pixelX: steadyPx, pixelY: 0 },
      { timestampSeconds: 2 * dt, pixelX: steadyPx + spuriousJumpPx, pixelY: 0 }, // spurious detection
      { timestampSeconds: 3 * dt, pixelX: steadyPx * 3, pixelY: 0 },
      { timestampSeconds: 4 * dt, pixelX: steadyPx * 4, pixelY: 0 },
      { timestampSeconds: 5 * dt, pixelX: steadyPx * 5, pixelY: 0 },
    ]

    const result = estimateSpeedFromTrack(sightings, reference)

    expect(result.speedMetersPerSecond).toBeLessThanOrEqual(50)
    expect(result.speedMetersPerSecond).toBeCloseTo(steadyPx * metersPerPx * 240, 0)
    expect(result.peakWindowStats?.rejectedAsImplausible).toBeGreaterThan(0)
  })
})

describe('estimateFocalLengthPixels', () => {
  it('derives focal length from an apparent width at a known distance', () => {
    // Ball held at 0.6m, appears 142.857px wide -> back out the same focal
    // length used to construct that number.
    const focalLength = estimateFocalLengthPixels(50, 0.6, REGULATION_VOLLEYBALL_DIAMETER_METERS)
    expect(focalLength).toBeCloseTo((50 * 0.6) / REGULATION_VOLLEYBALL_DIAMETER_METERS, 6)
  })

  it('throws for a non-positive apparent width', () => {
    expect(() => estimateFocalLengthPixels(0, 0.6)).toThrow()
  })
})

describe('estimateSpeedFromTrack3D', () => {
  const calibration: CameraCalibration = {
    focalLengthPx: 1000,
    principalPointX: 320,
    principalPointY: 240,
  }

  // Projects a known constant-velocity 3D trajectory through the same
  // pinhole model estimateSpeedFromTrack3D inverts, so feeding the result
  // back in should recover the original velocity's magnitude.
  function projectSynthetic(
    position0: Position3D,
    velocity: Position3D,
    timestamps: number[],
  ): BallSightingWithSize[] {
    return timestamps.map((t) => {
      const z = position0.z + velocity.z * t
      const x = position0.x + velocity.x * t
      const y = position0.y + velocity.y * t
      return {
        timestampSeconds: t,
        pixelX: calibration.principalPointX + (x * calibration.focalLengthPx) / z,
        pixelY: calibration.principalPointY + (y * calibration.focalLengthPx) / z,
        boxWidthPixels: (REGULATION_VOLLEYBALL_DIAMETER_METERS * calibration.focalLengthPx) / z,
      }
    })
  }

  const timestamps = [0, 1 / 240, 2 / 240, 3 / 240, 4 / 240]

  it('recovers speed for a ball moving directly toward the camera', () => {
    // This is exactly the case the 2D math gets wrong: pure depth motion
    // produces zero lateral pixel displacement, so a 2D estimator would
    // report ~0 speed here even though the ball is genuinely moving at 8 m/s.
    const velocity: Position3D = { x: 0, y: 0, z: -8 }
    const sightings = projectSynthetic({ x: 0, y: 0, z: 4 }, velocity, timestamps)

    const result = estimateSpeedFromTrack3D(sightings, calibration)

    expect(result.speedMetersPerSecond).toBeCloseTo(8, 6)
    expect(result.confidence).toBe('high')
  })

  it('recovers speed for pure lateral motion (matches the 2D case)', () => {
    const velocity: Position3D = { x: 6, y: 0, z: 0 }
    const sightings = projectSynthetic({ x: 0, y: 0, z: 4 }, velocity, timestamps)

    const result = estimateSpeedFromTrack3D(sightings, calibration)

    expect(result.speedMetersPerSecond).toBeCloseTo(6, 6)
  })

  it('recovers speed for diagonal motion combining lateral and depth', () => {
    const velocity: Position3D = { x: 4, y: 0, z: -6 }
    const sightings = projectSynthetic({ x: 0, y: 0, z: 5 }, velocity, timestamps)

    const result = estimateSpeedFromTrack3D(sightings, calibration)

    expect(result.speedMetersPerSecond).toBeCloseTo(Math.hypot(4, 0, 6), 6)
  })

  it('rejects a single noisy frame instead of reporting it as the peak', () => {
    // A dense, steady 6 m/s track with one corrupted detection: the ball's
    // box width on a single frame reads half its true size (a common jitter
    // from motion blur / a loose box), which would spike that frame's depth
    // and, without smoothing, produce a large false velocity that the old
    // "max window" estimator would report as the peak. Median-smoothing the
    // width series plus the robust (percentile) peak should keep the result
    // at the true speed.
    const denseTimestamps = Array.from({ length: 12 }, (_, i) => i / 240)
    const sightings = projectSynthetic({ x: 0, y: 0, z: 4 }, { x: 6, y: 0, z: 0 }, denseTimestamps)
    sightings[6].boxWidthPixels /= 2 // corrupt one frame

    const result = estimateSpeedFromTrack3D(sightings, calibration)

    expect(result.speedMetersPerSecond).toBeCloseTo(6, 3)
    expect(result.speedMetersPerSecond).toBeLessThan(20) // nowhere near the outlier-inflated value
  })

  it('rejects a cluster of consecutive corrupted frames the median filter alone cannot fix', () => {
    // A window=3 median smoother repairs one bad frame surrounded by good
    // neighbours (see the test above), but two bad frames in a row defeat
    // it — every 3-frame window touching either one still sees a corrupted
    // neighbour. This is closer to the real failure mode (docs/HANDOFF.md's
    // 204km/h reading): the plausibility ceiling is what actually catches it.
    const denseTimestamps = Array.from({ length: 12 }, (_, i) => i / 240)
    const sightings = projectSynthetic({ x: 0, y: 0, z: 4 }, { x: 6, y: 0, z: 0 }, denseTimestamps)
    sightings[6].boxWidthPixels /= 6
    sightings[7].boxWidthPixels /= 6

    const result = estimateSpeedFromTrack3D(sightings, calibration)

    expect(result.speedMetersPerSecond).toBeLessThanOrEqual(50)
    expect(result.peakWindowStats?.rejectedAsImplausible).toBeGreaterThan(0)
  })

  it('throws with fewer than two sightings', () => {
    const [sighting] = projectSynthetic({ x: 0, y: 0, z: 4 }, { x: 0, y: 0, z: 0 }, [0])
    expect(() => estimateSpeedFromTrack3D([sighting], calibration)).toThrow()
  })

  it('throws for a non-positive box width', () => {
    const badSighting: BallSightingWithSize = {
      timestampSeconds: 0,
      pixelX: 320,
      pixelY: 240,
      boxWidthPixels: 0,
    }
    const okSighting: BallSightingWithSize = {
      timestampSeconds: 1 / 240,
      pixelX: 320,
      pixelY: 240,
      boxWidthPixels: 50,
    }
    expect(() => estimateSpeedFromTrack3D([badSighting, okSighting], calibration)).toThrow()
  })
})

describe('depthDiagnostics', () => {
  // Reproduces the real drop-test geometry: camera side-on, ball falling
  // across the frame at a constant 3m distance. True depth velocity is zero,
  // so a clean track must report a depth share near zero — if this ever
  // regresses, the estimator has started inventing depth motion again.
  function sideOnDrop(widthJitter: number[] = []): BallSightingWithSize[] {
    // 3m away: 0.21m ball * 900px focal / 3m = 63px wide.
    const baseWidth = 63
    return Array.from({ length: 10 }, (_, i) => ({
      timestampSeconds: i / 60,
      pixelX: 640, // horizontally centred, so x contributes nothing
      pixelY: 200 + i * 20, // falling down the frame
      boxWidthPixels: baseWidth + (widthJitter[i] ?? 0),
    }))
  }

  const calibration: CameraCalibration = {
    focalLengthPx: 900,
    principalPointX: 640,
    principalPointY: 360,
  }

  it('returns null without enough sightings to fit', () => {
    expect(depthDiagnostics([], calibration)).toBeNull()
    expect(depthDiagnostics(sideOnDrop().slice(0, 1), calibration)).toBeNull()
  })

  it('reports ~zero depth motion for a clean constant-distance track', () => {
    const result = depthDiagnostics(sideOnDrop(), calibration)
    expect(result).not.toBeNull()
    expect(result!.depthVelocityShare).toBeCloseTo(0, 6)
    expect(result!.relativeDepthSpread).toBeCloseTo(0, 6)
    expect(result!.medianDepthMeters).toBeCloseTo(3, 2)
  })

  // The failure mode the drop test exposed: the ball never moved toward the
  // camera, but box-width jitter makes the estimator think it did. A drifting
  // width is the worst case, because the median filter can't remove a trend.
  it('surfaces spurious depth motion when box width drifts', () => {
    const drift = Array.from({ length: 10 }, (_, i) => i * 1.5)
    const result = depthDiagnostics(sideOnDrop(drift), calibration)
    expect(result!.depthVelocityShare).toBeGreaterThan(0.1)
    expect(result!.relativeDepthSpread).toBeGreaterThan(0.1)
  })

  it('reports genuine depth motion when the ball really approaches', () => {
    // Width growing from 40px to 80px is the ball halving its distance.
    const approaching: BallSightingWithSize[] = Array.from({ length: 10 }, (_, i) => ({
      timestampSeconds: i / 60,
      pixelX: 640,
      pixelY: 360,
      boxWidthPixels: 40 + i * 4.4,
    }))
    const result = depthDiagnostics(approaching, calibration)
    // Dead-centre in frame and moving only in depth: essentially all of it.
    expect(result!.depthVelocityShare).toBeGreaterThan(0.9)
  })
})

describe('trackExtent', () => {
  // 0.21m ball detected 50px wide -> 0.0042 m/px.
  const metersPerPx = REGULATION_VOLLEYBALL_DIAMETER_METERS / 50

  // A ball falling straight down the frame, sampled at 60fps.
  function fall(count: number, pixelsPerFrame: number) {
    return Array.from({ length: count }, (_, i) => ({
      timestampSeconds: i / 60,
      pixelX: 640,
      pixelY: 100 + i * pixelsPerFrame,
    }))
  }

  it('returns null without two sightings to span', () => {
    expect(trackExtent([], metersPerPx)).toBeNull()
    expect(trackExtent(fall(1, 10), metersPerPx)).toBeNull()
  })

  it('measures the real-world extent actually covered', () => {
    // 40 samples, 10px apart -> 390px of travel -> ~1.64m.
    const extent = trackExtent(fall(40, 10), metersPerPx)
    expect(extent!.sightingCount).toBe(40)
    expect(extent!.spanSeconds).toBeCloseTo(39 / 60, 5)
    expect(extent!.verticalMeters).toBeCloseTo(390 * metersPerPx, 5)
    expect(extent!.horizontalMeters).toBeCloseTo(0, 5)
    expect(extent!.pathLengthMeters).toBeCloseTo(390 * metersPerPx, 5)
  })

  // The whole point: a track that stops after a fraction of a known drop is
  // exactly what a partial-tracking failure looks like, and it must be
  // visible rather than hidden behind a plausible-looking speed.
  it('reports a short extent when tracking stops early', () => {
    const extent = trackExtent(fall(5, 10), metersPerPx)
    expect(extent!.verticalMeters).toBeLessThan(0.2)
  })

  it('is order-independent', () => {
    const forward = trackExtent(fall(10, 10), metersPerPx)
    const shuffled = trackExtent([...fall(10, 10)].reverse(), metersPerPx)
    expect(shuffled!.verticalMeters).toBeCloseTo(forward!.verticalMeters, 6)
    expect(shuffled!.spanSeconds).toBeCloseTo(forward!.spanSeconds, 6)
  })
})
