// Challenge links (PRD §7.5 / §10 growth mechanic #3): a one-tap "Beat my
// 58 mph serve" link that opens a public landing page for one attempt.
//
// Pure — the origin is passed in rather than read off window, so this tests
// without a DOM and so a share URL can be built server-side later without a
// rewrite. The landing route itself is public by design (that's the point of a
// challenge link), which is why it reads through the get-challenge Edge
// Function rather than the RLS-protected attempts table.

import type { AttemptType } from './attemptTypes'
import { ATTEMPT_TYPE_LABEL } from './attemptTypes'
import { formatSpeed } from './units'
import type { SpeedUnit } from './units'

export function challengePath(attemptId: string): string {
  return `/challenge/${attemptId}`
}

export function challengeUrl(origin: string, attemptId: string): string {
  // Tolerates a trailing slash on the origin so callers can pass
  // window.location.origin or a configured base URL without normalizing first.
  return `${origin.replace(/\/+$/, '')}${challengePath(attemptId)}`
}

// The message that rides along with a shared card or link. Keeps the branded
// mention in the text (PRD §10 #4 wants QuickSpike visible on every shared
// asset — the image carries the watermark, this carries the name).
export function challengeMessage(
  speedMph: number,
  attemptType: AttemptType,
  unit: SpeedUnit,
  options: { displayName?: string; url?: string } = {},
): string {
  const shot = ATTEMPT_TYPE_LABEL[attemptType].toLowerCase()
  const who = options.displayName ? `${options.displayName}'s` : 'my'
  const head = `Beat ${who} ${formatSpeed(speedMph, unit)} ${shot} on QuickSpike`
  return options.url ? `${head} — ${options.url}` : head
}

// Caption used when sharing a result that isn't framed as a challenge (e.g. a
// PR celebration share).
export function resultShareMessage(
  speedMph: number,
  attemptType: AttemptType,
  unit: SpeedUnit,
  options: { isPr?: boolean; url?: string } = {},
): string {
  const shot = ATTEMPT_TYPE_LABEL[attemptType].toLowerCase()
  const head = options.isPr
    ? `New PR — ${formatSpeed(speedMph, unit)} ${shot} on QuickSpike`
    : `${formatSpeed(speedMph, unit)} ${shot} on QuickSpike`
  return options.url ? `${head} — ${options.url}` : head
}
