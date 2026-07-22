import { describe, expect, it } from 'vitest'
import {
  REGULATION_VOLLEYBALL_DIAMETER_METERS,
  estimateSpeed,
  estimateSpeedFromTrack,
  metersPerPixel,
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

  it('throws with fewer than two sightings', () => {
    expect(() => estimateSpeedFromTrack([{ timestampSeconds: 0, pixelX: 0, pixelY: 0 }], reference)).toThrow()
  })
})
