// Confidence presentation (PRD §7.1).
//
// The PRD is specific about this: a low-confidence reading must be shown as a
// *range* ("estimated range 55–68 mph"), not a single number wearing a warning
// label, because a precise-looking figure reads as precise no matter what's
// printed next to it. High-confidence readings stay a single number.

import type { ConfidenceLevel } from './attemptTypes'
import { toDisplaySpeed, unitLabel, type SpeedUnit } from './units'

// PRD §11.1 notes published video-based speed work lands most readings within
// roughly 10% of a radar gun. Low-confidence captures (below the frame-rate
// floor) are worse than that published best case, so the band is wider.
export const LOW_CONFIDENCE_MARGIN = 0.15

export interface SpeedRange {
  lowMph: number
  highMph: number
}

// Null for high-confidence readings — the caller renders the point estimate.
export function speedRangeMph(mph: number, confidence: ConfidenceLevel): SpeedRange | null {
  if (confidence === 'high') return null
  return {
    lowMph: mph * (1 - LOW_CONFIDENCE_MARGIN),
    highMph: mph * (1 + LOW_CONFIDENCE_MARGIN),
  }
}

// The headline string for a reading: "62 mph" when confident, "55–68 mph" when
// not. Rounded to whole units — sub-mph precision on an estimate this noisy is
// exactly the false precision the PRD warns against.
export function formatEstimate(
  mph: number,
  confidence: ConfidenceLevel,
  unit: SpeedUnit,
): string {
  const range = speedRangeMph(mph, confidence)
  if (!range) return `${Math.round(toDisplaySpeed(mph, unit))} ${unitLabel(unit)}`
  return `${Math.round(toDisplaySpeed(range.lowMph, unit))}–${Math.round(
    toDisplaySpeed(range.highMph, unit),
  )} ${unitLabel(unit)}`
}

// Why a reading landed in the low band, in the user's terms. Frame rate is the
// dominant factor by a wide margin (see docs/plan.md's accuracy notes), so
// that's what this names rather than a generic "conditions" hand-wave.
export function confidenceExplanation(
  confidence: ConfidenceLevel,
  deviceFrameRate: number | null,
): string {
  if (confidence === 'high') {
    return 'Captured fast enough to resolve the ball through its fastest moment.'
  }
  if (deviceFrameRate && deviceFrameRate > 0) {
    return `Recorded at about ${Math.round(deviceFrameRate)}fps — below the frame rate needed to catch a full-speed swing cleanly, so this is shown as a range.`
  }
  return 'Recorded below the frame rate needed to catch a full-speed swing cleanly, so this is shown as a range.'
}
