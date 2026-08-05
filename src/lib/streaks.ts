// Training-streak math (PRD §7.4). Pure: it takes local calendar-day keys
// (YYYY-MM-DD, as produced by progressStats.toLocalDateKey) and today's key,
// and returns the streak summary. No clock access of its own, so tests can
// pin "today" without faking timers.

const DAY_MS = 86_400_000

export interface StreakSummary {
  currentDays: number
  longestDays: number
  lastActiveDateKey: string | null
  /**
   * True when the streak is alive but today hasn't been recorded yet — the
   * state a "don't lose your streak" nudge is for. PRD §14 explicitly warns
   * against guilt-based streak pressure, so the UI phrases this as an
   * opportunity, and it's never shown when currentDays is 0.
   */
  atRisk: boolean
}

// Parsed as UTC midnight deliberately: the keys are already local calendar
// days, so treating them as UTC makes day arithmetic exact and immune to DST
// transitions (a local-midnight + 24h step lands at 23:00 or 01:00 twice a
// year and would silently break a streak).
function keyToUtcMs(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

export function computeStreak(dateKeys: string[], todayKey: string): StreakSummary {
  const unique = [...new Set(dateKeys)].sort()
  if (unique.length === 0) {
    return { currentDays: 0, longestDays: 0, lastActiveDateKey: null, atRisk: false }
  }

  // Longest run of consecutive days anywhere in the history.
  let longest = 1
  let run = 1
  for (let i = 1; i < unique.length; i++) {
    const gap = keyToUtcMs(unique[i]) - keyToUtcMs(unique[i - 1])
    run = gap === DAY_MS ? run + 1 : 1
    if (run > longest) longest = run
  }

  const todayMs = keyToUtcMs(todayKey)
  const lastActiveDateKey = unique[unique.length - 1]
  const lastMs = keyToUtcMs(lastActiveDateKey)
  const daysSinceLast = Math.round((todayMs - lastMs) / DAY_MS)

  // A streak survives "haven't recorded yet today" — it only breaks once a
  // full day has been missed. Anything older than yesterday is a dead streak.
  if (daysSinceLast > 1 || daysSinceLast < 0) {
    return { currentDays: 0, longestDays: longest, lastActiveDateKey, atRisk: false }
  }

  let current = 1
  for (let i = unique.length - 1; i > 0; i--) {
    const gap = keyToUtcMs(unique[i]) - keyToUtcMs(unique[i - 1])
    if (gap !== DAY_MS) break
    current++
  }

  return {
    currentDays: current,
    longestDays: Math.max(longest, current),
    lastActiveDateKey,
    atRisk: daysSinceLast === 1,
  }
}
