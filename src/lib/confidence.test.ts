import { describe, expect, it } from 'vitest'
import { confidenceExplanation, formatEstimate, speedRangeMph } from './confidence'

describe('speedRangeMph', () => {
  it('returns null for a high-confidence reading', () => {
    expect(speedRangeMph(60, 'high')).toBeNull()
  })

  it('brackets a low-confidence reading symmetrically', () => {
    const range = speedRangeMph(60, 'low')
    expect(range?.lowMph).toBeCloseTo(51)
    expect(range?.highMph).toBeCloseTo(69)
  })
})

describe('formatEstimate', () => {
  it('shows a single number when confident', () => {
    expect(formatEstimate(62, 'high', 'mph')).toBe('62 mph')
  })

  // PRD §7.1 is explicit that a low-confidence estimate must not be presented
  // as a single precise-looking figure.
  it('shows a range when not confident', () => {
    expect(formatEstimate(60, 'low', 'mph')).toBe('51–69 mph')
  })

  it('converts to km/h for display without changing the stored unit', () => {
    expect(formatEstimate(62, 'high', 'kmh')).toBe('100 km/h')
  })
})

describe('confidenceExplanation', () => {
  it('names the measured frame rate when one is known', () => {
    expect(confidenceExplanation('low', 30)).toContain('30fps')
  })

  it('falls back to a frame-rate explanation with no reported rate', () => {
    expect(confidenceExplanation('low', null)).toContain('frame rate')
  })

  it('reassures on a high-confidence reading', () => {
    expect(confidenceExplanation('high', 240)).toContain('fast enough')
  })
})
