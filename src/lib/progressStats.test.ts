import { describe, expect, it } from 'vitest'
import {
  bestSpeedByType,
  groupIntoSessions,
  latestVsPreviousSession,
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
