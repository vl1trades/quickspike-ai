import { describe, expect, it } from 'vitest'
import {
  activeDateKeys,
  bestSpeedByType,
  filterByDateRange,
  groupIntoSessions,
  latestVsPreviousSession,
  latestVsSession,
  percentileRank,
  personalRecordCount,
  speedSeries,
  toLocalDateKey,
  type AttemptLike,
} from './progressStats'

// Helper to build an attempt at a given local date/time.
function attempt(dateTime: string, type: string, speed: number, isPr = false): AttemptLike {
  return { created_at: new Date(dateTime).toISOString(), attempt_type: type, estimated_speed_mph: speed, is_pr: isPr }
}

describe('toLocalDateKey', () => {
  it('formats the local calendar day', () => {
    expect(toLocalDateKey(new Date('2026-07-24T13:00:00').toISOString())).toBe('2026-07-24')
  })
})

describe('groupIntoSessions', () => {
  it('groups attempts by day, newest session first, with per-session best', () => {
    const attempts = [
      attempt('2026-07-24T10:00:00', 'spike', 40),
      attempt('2026-07-24T10:05:00', 'spike', 55),
      attempt('2026-07-22T09:00:00', 'serve', 30),
    ]

    const sessions = groupIntoSessions(attempts)

    expect(sessions.map((s) => s.dateKey)).toEqual(['2026-07-24', '2026-07-22'])
    expect(sessions[0].bestSpeedMph).toBe(55)
    expect(sessions[0].attempts).toHaveLength(2)
    // newest attempt within the session comes first
    expect(sessions[0].attempts[0].estimated_speed_mph).toBe(55)
  })

  it('returns an empty array for no attempts', () => {
    expect(groupIntoSessions([])).toEqual([])
  })
})

describe('bestSpeedByType', () => {
  it('takes the max speed per attempt type', () => {
    const attempts = [
      attempt('2026-07-24T10:00:00', 'spike', 40),
      attempt('2026-07-24T10:05:00', 'spike', 58),
      attempt('2026-07-24T10:10:00', 'serve', 33),
    ]
    expect(bestSpeedByType(attempts)).toEqual({ spike: 58, serve: 33 })
  })
})

describe('latestVsPreviousSession', () => {
  it('computes the delta between the two most recent sessions', () => {
    const sessions = groupIntoSessions([
      attempt('2026-07-24T10:00:00', 'spike', 55),
      attempt('2026-07-22T10:00:00', 'spike', 48),
    ])
    const cmp = latestVsPreviousSession(sessions)
    expect(cmp).toEqual({ latestBestMph: 55, previousBestMph: 48, deltaMph: 7 })
  })

  it('returns null with fewer than two sessions', () => {
    const sessions = groupIntoSessions([attempt('2026-07-24T10:00:00', 'spike', 55)])
    expect(latestVsPreviousSession(sessions)).toBeNull()
  })
})

describe('speedSeries', () => {
  it('returns oldest-to-newest points, optionally filtered by type', () => {
    const attempts = [
      attempt('2026-07-24T10:10:00', 'serve', 33),
      attempt('2026-07-24T10:00:00', 'spike', 40),
      attempt('2026-07-24T10:05:00', 'spike', 55),
    ]

    const all = speedSeries(attempts)
    expect(all.map((p) => p.speedMph)).toEqual([40, 55, 33]) // chronological

    const spikesOnly = speedSeries(attempts, 'spike')
    expect(spikesOnly.map((p) => p.speedMph)).toEqual([40, 55])
  })
})

describe('latestVsSession', () => {
  const sessions = groupIntoSessions([
    attempt('2026-07-30T10:00:00', 'spike', 60),
    attempt('2026-07-20T10:00:00', 'spike', 50),
    attempt('2026-06-30T10:00:00', 'spike', 40),
  ])

  // PRD §7.2 wants "vs. any previous session", not only the adjacent one —
  // that's what answers "am I better than I was a month ago?".
  it('compares the newest session against an arbitrary earlier one', () => {
    const comparison = latestVsSession(sessions, '2026-06-30')
    expect(comparison).toEqual({ latestBestMph: 60, previousBestMph: 40, deltaMph: 20 })
  })

  it('returns null when the chosen session is the latest one', () => {
    expect(latestVsSession(sessions, '2026-07-30')).toBeNull()
  })

  it('returns null for a date with no session', () => {
    expect(latestVsSession(sessions, '2026-01-01')).toBeNull()
  })
})

describe('filterByDateRange', () => {
  const now = new Date('2026-07-30T12:00:00').getTime()
  const attempts = [
    attempt('2026-07-29T10:00:00', 'spike', 60),
    attempt('2026-07-10T10:00:00', 'spike', 50),
    attempt('2026-04-10T10:00:00', 'spike', 40),
  ]

  it('keeps everything for the all-time range', () => {
    expect(filterByDateRange(attempts, 'all', now)).toHaveLength(3)
  })

  it('keeps only attempts inside a 7-day window', () => {
    const recent = filterByDateRange(attempts, '7d', now)
    expect(recent.map((a) => a.estimated_speed_mph)).toEqual([60])
  })

  it('keeps a wider window', () => {
    expect(filterByDateRange(attempts, '30d', now)).toHaveLength(2)
  })
})

describe('percentileRank', () => {
  it('places a value against a population', () => {
    expect(percentileRank(50, [10, 20, 30, 40, 50])).toBe(100)
    expect(percentileRank(30, [10, 20, 30, 40, 50])).toBe(60)
  })

  // "Top 0%" against nobody is not a stat worth printing on a shareable card.
  it('returns null for an empty population rather than a misleading 100', () => {
    expect(percentileRank(50, [])).toBeNull()
  })
})

describe('personalRecordCount / activeDateKeys', () => {
  const attempts = [
    attempt('2026-07-30T10:00:00', 'spike', 60, true),
    attempt('2026-07-30T11:00:00', 'spike', 55),
    attempt('2026-07-28T10:00:00', 'serve', 40, true),
  ]

  it('counts server-flagged records', () => {
    expect(personalRecordCount(attempts)).toBe(2)
  })

  it('collapses multiple attempts on one day to a single active day', () => {
    expect(activeDateKeys(attempts)).toEqual(['2026-07-30', '2026-07-28'])
  })
})
