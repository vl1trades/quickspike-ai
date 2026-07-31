import { supabase } from '../lib/supabaseClient'
import type { AttemptType, ConfidenceLevel } from './attempts'
import type { AgeBracket, Gender } from './profiles'

// leaderboard_entries is server-computed (see supabase/functions/compute-leaderboard) —
// clients have no write policy on it, only public SELECT (migration 0001).
// Every row is 'Beta': submit-attempt never sets verification_status to
// 'verified' today, so nothing here has passed a trust check beyond the
// self-history outlier flag — see docs/HANDOFF.md's open accuracy question.
export interface LeaderboardEntry {
  id: string
  rank: number
  userId: string
  attemptType: AttemptType
  gender: Gender
  ageBracket: AgeBracket
  estimatedSpeedMph: number
  confidenceLevel: ConfidenceLevel
  displayName: string
  school: string | null
  club: string | null
}

export interface ListLeaderboardInput {
  attemptType: AttemptType
  ageBracket: AgeBracket
  gender: Gender
}

export async function listLeaderboard(input: ListLeaderboardInput): Promise<LeaderboardEntry[]> {
  const { data, error } = await supabase
    .from('leaderboard_entries')
    .select(
      'id, rank, user_id, attempt_type, gender, age_bracket, profiles!inner(display_name, school, club), attempts!inner(estimated_speed_mph, confidence_level)',
    )
    .eq('scope', 'global')
    .eq('attempt_type', input.attemptType)
    .eq('age_bracket', input.ageBracket)
    .eq('gender', input.gender)
    .order('rank', { ascending: true })

  if (error) throw error

  // Without a generated Database type, supabase-js infers embedded
  // to-one relationships as arrays — !inner guarantees exactly one element.
  return (data ?? []).map((row) => {
    const profile = row.profiles[0]
    const attempt = row.attempts[0]
    return {
      id: row.id,
      rank: row.rank,
      userId: row.user_id,
      attemptType: row.attempt_type,
      gender: row.gender,
      ageBracket: row.age_bracket,
      displayName: profile.display_name,
      school: profile.school,
      club: profile.club,
      estimatedSpeedMph: attempt.estimated_speed_mph,
      confidenceLevel: attempt.confidence_level,
    }
  })
}
