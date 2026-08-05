// Pure helpers for the Progress screen. Deliberately free of any Supabase /
// client imports so they unit-test without env vars — they operate on plain
// attempt-shaped objects (structurally compatible with api/attempts Attempt).

export interface AttemptLike {
  attempt_type: string
  estimated_speed_mph: number
  created_at: string // ISO timestamp
  is_pr: boolean
  confidence_level?: 'high' | 'low'
}

// Generic over the attempt type so callers holding full `Attempt` rows get
// them back intact — the UI needs ids and clip paths that AttemptLike doesn't
// carry, and widening here would force an unsafe cast at every call site.
export interface Session<T extends AttemptLike = AttemptLike> {
  /** Local calendar day, YYYY-MM-DD — one "session" per day of activity. */
  dateKey: string
  attempts: T[]
  bestSpeedMph: number
}

export interface SpeedPoint {
  timestampMs: number
  speedMph: number
  /** Server-flagged personal record — the chart marks these. */
  isPr: boolean
}

export interface SessionComparison {
  latestBestMph: number
  previousBestMph: number
  deltaMph: number
}

// Local calendar day of an ISO timestamp. Local (not UTC) so an evening
// session doesn't split across two days for the user.
export function toLocalDateKey(iso: string): string {
  const d = new Date(iso)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// Groups attempts into per-day sessions, newest session first. Attempts may
// arrive in any order; each session's attempts come out newest-first.
export function groupIntoSessions<T extends AttemptLike>(attempts: T[]): Session<T>[] {
  const byDay = new Map<string, T[]>()
  for (const attempt of attempts) {
    const key = toLocalDateKey(attempt.created_at)
    const bucket = byDay.get(key)
    if (bucket) bucket.push(attempt)
    else byDay.set(key, [attempt])
  }

  return [...byDay.entries()]
    .map(([dateKey, dayAttempts]) => ({
      dateKey,
      attempts: [...dayAttempts].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
      bestSpeedMph: Math.max(...dayAttempts.map((a) => a.estimated_speed_mph)),
    }))
    .sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1))
}

// Best (max) speed per attempt type across all attempts — these are the PRs.
export function bestSpeedByType(attempts: AttemptLike[]): Record<string, number> {
  const best: Record<string, number> = {}
  for (const attempt of attempts) {
    const current = best[attempt.attempt_type]
    if (current === undefined || attempt.estimated_speed_mph > current) {
      best[attempt.attempt_type] = attempt.estimated_speed_mph
    }
  }
  return best
}

// Most recent session's best vs. the previous session's best — the PRD's
// "vs. last session" delta (§7.2). Null when there aren't two sessions to
// compare yet.
export function latestVsPreviousSession(sessions: Session[]): SessionComparison | null {
  if (sessions.length < 2) return null
  const latestBestMph = sessions[0].bestSpeedMph
  const previousBestMph = sessions[1].bestSpeedMph
  return {
    latestBestMph,
    previousBestMph,
    deltaMph: latestBestMph - previousBestMph,
  }
}

// The other half of §7.2's requirement: "vs. *any* previous session", not just
// the immediately preceding one — that's what answers "am I better than I was
// a month ago?". Compares the newest session against whichever earlier session
// the user picks. Null if the key doesn't match a session, or names the latest
// one (comparing a session to itself is a no-op, not a zero delta worth
// rendering).
export function latestVsSession(
  sessions: Session[],
  previousDateKey: string,
): SessionComparison | null {
  if (sessions.length < 2) return null
  const previous = sessions.find((s) => s.dateKey === previousDateKey)
  if (!previous || previous.dateKey === sessions[0].dateKey) return null
  return {
    latestBestMph: sessions[0].bestSpeedMph,
    previousBestMph: previous.bestSpeedMph,
    deltaMph: sessions[0].bestSpeedMph - previous.bestSpeedMph,
  }
}

// --- date range filtering (PRD §7.2: trend "filterable by attempt type and
// date range") ----------------------------------------------------------

export type DateRangeKey = '7d' | '30d' | '90d' | 'all'

export const DATE_RANGE_DAYS: Record<DateRangeKey, number | null> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null,
}

export const DATE_RANGE_LABEL: Record<DateRangeKey, string> = {
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  all: 'All time',
}

// `nowMs` is a parameter rather than a Date.now() call so this is testable
// without faking the clock, matching the rest of this module.
export function filterByDateRange<T extends { created_at: string }>(
  attempts: T[],
  range: DateRangeKey,
  nowMs: number,
): T[] {
  const days = DATE_RANGE_DAYS[range]
  if (days === null) return attempts
  const cutoff = nowMs - days * 86_400_000
  return attempts.filter((a) => new Date(a.created_at).getTime() >= cutoff)
}

// --- percentile (PRD §10 #1: the Speed Card carries "speed, PR status,
// percentile") -----------------------------------------------------------

// Share of the population a value meets or beats, 0–100. An empty population
// returns null rather than a misleading 100 — "top 0%" against nobody is not a
// stat worth printing on a shareable card.
export function percentileRank(value: number, population: number[]): number | null {
  if (population.length === 0) return null
  const atOrBelow = population.filter((p) => p <= value).length
  return Math.round((atOrBelow / population.length) * 100)
}

// Count of attempts flagged as personal records — feeds the record badges.
export function personalRecordCount(attempts: AttemptLike[]): number {
  return attempts.filter((a) => a.is_pr).length
}

// Every distinct local day the user recorded on, for streak computation.
export function activeDateKeys(attempts: AttemptLike[]): string[] {
  return [...new Set(attempts.map((a) => toLocalDateKey(a.created_at)))]
}

// Oldest-to-newest speed points for the trend chart, optionally filtered to
// one attempt type.
export function speedSeries(attempts: AttemptLike[], attemptType?: string): SpeedPoint[] {
  return attempts
    .filter((a) => !attemptType || a.attempt_type === attemptType)
    .map((a) => ({
      timestampMs: new Date(a.created_at).getTime(),
      speedMph: a.estimated_speed_mph,
      isPr: a.is_pr,
    }))
    .sort((a, b) => a.timestampMs - b.timestampMs)
}
