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

export interface Session {
  /** Local calendar day, YYYY-MM-DD — one "session" per day of activity. */
  dateKey: string
  attempts: AttemptLike[]
  bestSpeedMph: number
}

export interface SpeedPoint {
  timestampMs: number
  speedMph: number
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
export function groupIntoSessions(attempts: AttemptLike[]): Session[] {
  const byDay = new Map<string, AttemptLike[]>()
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

// Oldest-to-newest speed points for the trend chart, optionally filtered to
// one attempt type.
export function speedSeries(attempts: AttemptLike[], attemptType?: string): SpeedPoint[] {
  return attempts
    .filter((a) => !attemptType || a.attempt_type === attemptType)
    .map((a) => ({ timestampMs: new Date(a.created_at).getTime(), speedMph: a.estimated_speed_mph }))
    .sort((a, b) => a.timestampMs - b.timestampMs)
}
