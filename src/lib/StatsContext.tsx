import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { listMyAttempts, type Attempt } from '../api/attempts'
import { listMyBadges, type EarnedBadge } from '../api/badges'
import {
  activeDateKeys,
  bestSpeedByType,
  groupIntoSessions,
  personalRecordCount,
  toLocalDateKey,
  type Session,
} from './progressStats'
import { computeStreak, type StreakSummary } from './streaks'

// The signed-in user's own history, loaded once and shared. Home, Progress and
// Profile all need the same attempt list plus the same derived numbers
// (streak, bests, PR count); without this each would fetch it separately and
// they'd drift out of sync after a new submit.

interface StatsContextValue {
  attempts: Attempt[] | null
  badges: EarnedBadge[]
  sessions: Session[]
  bestByType: Record<string, number>
  streak: StreakSummary
  totalAttempts: number
  prCount: number
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
}

const StatsContext = createContext<StatsContextValue | null>(null)

const EMPTY_STREAK: StreakSummary = {
  currentDays: 0,
  longestDays: 0,
  lastActiveDateKey: null,
  atRisk: false,
}

export function StatsProvider({ children }: { children: ReactNode }) {
  const [attempts, setAttempts] = useState<Attempt[] | null>(null)
  const [badges, setBadges] = useState<EarnedBadge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setError(null)
    try {
      // Badges are a nice-to-have next to the history: if that table read
      // fails (e.g. the migration hasn't been applied yet) the rest of the app
      // should still work, so it's settled separately rather than as one
      // all-or-nothing await.
      const [attemptRows, badgeRows] = await Promise.all([
        listMyAttempts(),
        listMyBadges().catch(() => [] as EarnedBadge[]),
      ])
      setAttempts(attemptRows)
      setBadges(badgeRows)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your history')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<StatsContextValue>(() => {
    const rows = attempts ?? []
    return {
      attempts,
      badges,
      sessions: groupIntoSessions(rows),
      bestByType: bestSpeedByType(rows),
      streak:
        rows.length > 0
          ? computeStreak(activeDateKeys(rows), toLocalDateKey(new Date().toISOString()))
          : EMPTY_STREAK,
      totalAttempts: rows.length,
      prCount: personalRecordCount(rows),
      loading,
      error,
      refresh,
    }
  }, [attempts, badges, loading, error, refresh])

  return <StatsContext.Provider value={value}>{children}</StatsContext.Provider>
}

export function useStats(): StatsContextValue {
  const ctx = useContext(StatsContext)
  if (!ctx) throw new Error('useStats must be used within a StatsProvider')
  return ctx
}
