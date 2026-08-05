import { describe, expect, it } from 'vitest'
import { computeStreak } from './streaks'

describe('computeStreak', () => {
  it('reports no streak for an empty history', () => {
    expect(computeStreak([], '2026-07-30')).toEqual({
      currentDays: 0,
      longestDays: 0,
      lastActiveDateKey: null,
      atRisk: false,
    })
  })

  it('counts consecutive days ending today', () => {
    const result = computeStreak(['2026-07-28', '2026-07-29', '2026-07-30'], '2026-07-30')
    expect(result.currentDays).toBe(3)
    expect(result.longestDays).toBe(3)
    expect(result.atRisk).toBe(false)
  })

  it('keeps the streak alive but flags it at risk when today is not recorded yet', () => {
    const result = computeStreak(['2026-07-28', '2026-07-29'], '2026-07-30')
    expect(result.currentDays).toBe(2)
    expect(result.atRisk).toBe(true)
  })

  it('breaks the streak once a full day is missed', () => {
    const result = computeStreak(['2026-07-27', '2026-07-28'], '2026-07-30')
    expect(result.currentDays).toBe(0)
    expect(result.atRisk).toBe(false)
    // the broken run is still the longest one on record
    expect(result.longestDays).toBe(2)
  })

  it('ignores duplicate days within one session', () => {
    const result = computeStreak(['2026-07-30', '2026-07-30', '2026-07-29'], '2026-07-30')
    expect(result.currentDays).toBe(2)
  })

  it('remembers the longest historical streak even when the current one is shorter', () => {
    const result = computeStreak(
      ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-30'],
      '2026-07-30',
    )
    expect(result.currentDays).toBe(1)
    expect(result.longestDays).toBe(4)
  })

  it('spans a month boundary', () => {
    const result = computeStreak(['2026-06-29', '2026-06-30', '2026-07-01'], '2026-07-01')
    expect(result.currentDays).toBe(3)
  })

  // A local-midnight + 24h step lands off-by-an-hour across a DST change; the
  // UTC-based arithmetic in computeStreak is what keeps this at 3.
  it('spans a daylight-saving transition without breaking', () => {
    const result = computeStreak(['2026-03-07', '2026-03-08', '2026-03-09'], '2026-03-09')
    expect(result.currentDays).toBe(3)
  })

  it('does not count a future-dated entry as a live streak', () => {
    const result = computeStreak(['2026-08-05'], '2026-07-30')
    expect(result.currentDays).toBe(0)
  })
})
