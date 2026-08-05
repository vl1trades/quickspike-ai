import { describe, expect, it } from 'vitest'
import {
  BADGE_CATALOG,
  badgeDefinition,
  nextSpeedBadge,
  speedBadgeKey,
  streakBadgeKey,
  unlockedBadgeKeys,
  volumeBadgeKey,
  type BadgeContext,
} from './badges'

const EMPTY: BadgeContext = {
  bestByType: {},
  totalAttempts: 0,
  currentStreakDays: 0,
  personalRecordCount: 0,
}

describe('BADGE_CATALOG', () => {
  it('has no duplicate keys', () => {
    const keys = BADGE_CATALOG.map((b) => b.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  // Guards the one drift risk in this file: a threshold added to the milestone
  // tables without a matching catalog entry would render as a blank badge.
  it('defines every key that unlockedBadgeKeys can emit', () => {
    const everything = unlockedBadgeKeys({
      bestByType: { serve: 999, spike: 999, hit: 999 },
      totalAttempts: 9999,
      currentStreakDays: 9999,
      personalRecordCount: 9999,
    })
    for (const key of everything) {
      expect(badgeDefinition(key), `missing catalog entry for ${key}`).toBeDefined()
    }
  })
})

describe('unlockedBadgeKeys', () => {
  it('awards nothing to a brand-new account', () => {
    expect(unlockedBadgeKeys(EMPTY)).toEqual([])
  })

  it('awards every speed milestone at or below the personal best', () => {
    const keys = unlockedBadgeKeys({ ...EMPTY, bestByType: { serve: 45 } })
    expect(keys).toContain(speedBadgeKey('serve', 25))
    expect(keys).toContain(speedBadgeKey('serve', 35))
    expect(keys).toContain(speedBadgeKey('serve', 45))
    expect(keys).not.toContain(speedBadgeKey('serve', 55))
  })

  it('treats a threshold as met exactly on the boundary', () => {
    expect(unlockedBadgeKeys({ ...EMPTY, bestByType: { spike: 30 } })).toContain(
      speedBadgeKey('spike', 30),
    )
  })

  it('keeps speed ladders independent per attempt type', () => {
    const keys = unlockedBadgeKeys({ ...EMPTY, bestByType: { serve: 65 } })
    expect(keys.some((k) => k.startsWith('speed_spike'))).toBe(false)
  })

  it('awards streak and volume milestones', () => {
    const keys = unlockedBadgeKeys({ ...EMPTY, currentStreakDays: 7, totalAttempts: 12 })
    expect(keys).toContain(streakBadgeKey(3))
    expect(keys).toContain(streakBadgeKey(7))
    expect(keys).not.toContain(streakBadgeKey(14))
    expect(keys).toContain(volumeBadgeKey(10))
    expect(keys).not.toContain(volumeBadgeKey(50))
  })

  it('is idempotent — the full earned set, not a delta', () => {
    const context = { ...EMPTY, totalAttempts: 10, currentStreakDays: 3 }
    expect(unlockedBadgeKeys(context)).toEqual(unlockedBadgeKeys(context))
  })
})

describe('nextSpeedBadge', () => {
  it('points at the first unearned milestone', () => {
    const next = nextSpeedBadge('serve', 40)
    expect(next?.badge.key).toBe(speedBadgeKey('serve', 45))
    expect(next?.remainingLabel).toBe('5 mph to go')
  })

  it('measures progress from the previous milestone, not from zero', () => {
    // 40 mph sits halfway between the 35 and 45 mph serve milestones.
    expect(nextSpeedBadge('serve', 40)?.progress).toBeCloseTo(0.5)
  })

  it('handles a user with no attempts yet', () => {
    const next = nextSpeedBadge('spike', undefined)
    expect(next?.badge.key).toBe(speedBadgeKey('spike', 30))
    expect(next?.progress).toBe(0)
  })

  it('returns null once every milestone is unlocked', () => {
    expect(nextSpeedBadge('spike', 500)).toBeNull()
  })
})
