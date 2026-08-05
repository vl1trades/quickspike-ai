import { supabase } from '../lib/supabaseClient'

// Badges and streaks are both server-computed (submit-attempt writes them with
// the service role — a client that could award its own badges could award
// itself anything). These are read-only accessors.

export interface EarnedBadge {
  badge_key: string
  unlocked_at: string
}

// NOTE: there is deliberately no streak reader here. submit-attempt writes the
// streaks table server-side (so it can gate badges on it), but the UI derives
// the same numbers from the attempt list it already has via lib/streaks —
// which avoids a second round trip and keeps the displayed streak consistent
// with the history shown next to it. Both use identical day arithmetic; the
// stored row is the authoritative copy for anything server-side.

// Badges are publicly readable (migration 0001) so a shared profile can show
// someone's trophy case; passing no user id returns the caller's own.
export async function listMyBadges(userId?: string): Promise<EarnedBadge[]> {
  let query = supabase.from('badges').select('badge_key, unlocked_at')
  if (userId) query = query.eq('user_id', userId)
  const { data, error } = await query.order('unlocked_at', { ascending: false })
  if (error) throw error
  return data ?? []
}
