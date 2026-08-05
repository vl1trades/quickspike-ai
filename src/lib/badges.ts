// Badge catalog and unlock rules (PRD §7.4).
//
// IMPORTANT — this file is mirrored server-side. The authoritative unlock
// decision is made by supabase/functions/submit-attempt/index.ts using the
// service role, because a client that could award its own badges could award
// itself anything. The copy here exists so the UI can render a badge's name
// and, crucially, show *progress toward the next one* without a round trip.
// The two threshold tables must stay in sync; each file points at the other.

import type { AttemptType } from './attemptTypes'
import { ATTEMPT_TYPE_LABEL } from './attemptTypes'

export type BadgeGroup = 'speed' | 'streak' | 'volume' | 'record'
export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'elite'

export interface BadgeDefinition {
  key: string
  name: string
  description: string
  group: BadgeGroup
  tier: BadgeTier
}

// Speed milestones in mph, per attempt type. Spike thresholds sit above serve
// thresholds because an attack is simply the faster shot — using one shared
// ladder would make the serve badges unreachable and the spike badges trivial.
export const SPEED_MILESTONES_MPH: Record<AttemptType, number[]> = {
  serve: [25, 35, 45, 55, 65],
  spike: [30, 40, 50, 60, 70],
  hit: [20, 30, 40, 50, 60],
}

export const STREAK_MILESTONES_DAYS = [3, 7, 14, 30]
export const VOLUME_MILESTONES = [1, 10, 50, 100]
export const RECORD_MILESTONES = [1, 5, 25]

const TIER_BY_INDEX: BadgeTier[] = ['bronze', 'bronze', 'silver', 'gold', 'elite']

function tierForIndex(index: number): BadgeTier {
  return TIER_BY_INDEX[Math.min(index, TIER_BY_INDEX.length - 1)]
}

export function speedBadgeKey(type: AttemptType, mph: number): string {
  return `speed_${type}_${mph}`
}

export function streakBadgeKey(days: number): string {
  return `streak_${days}`
}

export function volumeBadgeKey(count: number): string {
  return `volume_${count}`
}

export function recordBadgeKey(count: number): string {
  return `record_${count}`
}

function buildCatalog(): BadgeDefinition[] {
  const all: BadgeDefinition[] = []

  for (const type of Object.keys(SPEED_MILESTONES_MPH) as AttemptType[]) {
    SPEED_MILESTONES_MPH[type].forEach((mph, index) => {
      all.push({
        key: speedBadgeKey(type, mph),
        name: `${mph} mph ${ATTEMPT_TYPE_LABEL[type]}`,
        description: `Recorded a ${ATTEMPT_TYPE_LABEL[type].toLowerCase()} at ${mph} mph or faster.`,
        group: 'speed',
        tier: tierForIndex(index),
      })
    })
  }

  STREAK_MILESTONES_DAYS.forEach((days, index) => {
    all.push({
      key: streakBadgeKey(days),
      name: `${days}-day streak`,
      description: `Recorded at least one attempt on ${days} days in a row.`,
      group: 'streak',
      tier: tierForIndex(index + 1),
    })
  })

  VOLUME_MILESTONES.forEach((count, index) => {
    all.push({
      key: volumeBadgeKey(count),
      name: count === 1 ? 'First swing' : `${count} attempts`,
      description:
        count === 1
          ? 'Recorded your very first attempt.'
          : `Recorded ${count} attempts in total.`,
      group: 'volume',
      tier: tierForIndex(index),
    })
  })

  RECORD_MILESTONES.forEach((count, index) => {
    all.push({
      key: recordBadgeKey(count),
      name: count === 1 ? 'First record' : `${count} personal records`,
      description:
        count === 1
          ? 'Set your first personal record.'
          : `Broke your own personal record ${count} times.`,
      group: 'record',
      tier: tierForIndex(index + 1),
    })
  })

  return all
}

export const BADGE_CATALOG: BadgeDefinition[] = buildCatalog()

const BY_KEY = new Map(BADGE_CATALOG.map((badge) => [badge.key, badge]))

export function badgeDefinition(key: string): BadgeDefinition | undefined {
  return BY_KEY.get(key)
}

export interface BadgeContext {
  /** Best speed in mph per attempt type — the user's PRs. */
  bestByType: Record<string, number>
  totalAttempts: number
  currentStreakDays: number
  /** How many attempts were flagged is_pr by the server. */
  personalRecordCount: number
}

// Every badge the context has earned. Pure and idempotent: it returns the full
// earned set rather than a delta, so the caller can diff it against what's
// already stored and award only what's new.
export function unlockedBadgeKeys(context: BadgeContext): string[] {
  const keys: string[] = []

  for (const type of Object.keys(SPEED_MILESTONES_MPH) as AttemptType[]) {
    const best = context.bestByType[type]
    if (best === undefined) continue
    for (const mph of SPEED_MILESTONES_MPH[type]) {
      if (best >= mph) keys.push(speedBadgeKey(type, mph))
    }
  }

  for (const days of STREAK_MILESTONES_DAYS) {
    if (context.currentStreakDays >= days) keys.push(streakBadgeKey(days))
  }

  for (const count of VOLUME_MILESTONES) {
    if (context.totalAttempts >= count) keys.push(volumeBadgeKey(count))
  }

  for (const count of RECORD_MILESTONES) {
    if (context.personalRecordCount >= count) keys.push(recordBadgeKey(count))
  }

  return keys
}

export interface NextBadgeProgress {
  badge: BadgeDefinition
  /** 0–1, how far the user is toward unlocking it. */
  progress: number
  /** Human-readable gap, e.g. "4 mph to go". */
  remainingLabel: string
}

// The nearest unearned speed badge for a type — powers the "next milestone"
// nudge on the Home screen. Returns null once every milestone for that type is
// already unlocked.
export function nextSpeedBadge(
  type: AttemptType,
  bestMph: number | undefined,
): NextBadgeProgress | null {
  const best = bestMph ?? 0
  const next = SPEED_MILESTONES_MPH[type].find((mph) => best < mph)
  if (next === undefined) return null
  const badge = badgeDefinition(speedBadgeKey(type, next))
  if (!badge) return null

  // Progress is measured from the previous milestone, not from zero — from
  // zero, a user at 44 of 45 mph would show a nearly-full bar their whole
  // first week and then barely move, which reads as broken.
  const milestones = SPEED_MILESTONES_MPH[type]
  const previous = [...milestones].reverse().find((mph) => mph <= best) ?? 0
  const span = next - previous
  const progress = span <= 0 ? 0 : Math.max(0, Math.min(1, (best - previous) / span))

  return {
    badge,
    progress,
    remainingLabel: `${Math.max(1, Math.ceil(next - best))} mph to go`,
  }
}
