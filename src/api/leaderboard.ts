import { supabase } from '../lib/supabaseClient'
import type { AttemptType, ConfidenceLevel } from '../lib/attemptTypes'
import type { AgeBracket, Gender, LeaderboardScope } from '../lib/profileTypes'

// leaderboard_entries is server-computed (see supabase/functions/compute-leaderboard) —
// clients have no write policy on it, only public SELECT (migration 0001).
// Rows are 'Beta' unless verification_status says otherwise: nothing here has
// passed a trust check beyond the self-history outlier flag — see
// docs/HANDOFF.md's open accuracy question.
export interface LeaderboardEntry {
  id: string
  rank: number
  userId: string
  attemptId: string
  attemptType: AttemptType
  gender: Gender
  ageBracket: AgeBracket
  estimatedSpeedMph: number
  confidenceLevel: ConfidenceLevel
  verificationStatus: 'unverified' | 'verified' | 'flagged'
  displayName: string
  school: string | null
  club: string | null
  city: string | null
}

export interface ListLeaderboardInput {
  scope: LeaderboardScope
  /** School/club/city name for the scoped boards; ignored for global/friends. */
  scopeKey?: string | null
  attemptType: AttemptType
  ageBracket: AgeBracket
  gender: Gender
}

export async function listLeaderboard(input: ListLeaderboardInput): Promise<LeaderboardEntry[]> {
  // Friends is the one scope that is NOT materialized, deliberately: it's
  // per-viewer, so writing it into leaderboard_entries would mean one row set
  // per user (O(users × friends) rows, rewritten whenever anyone submits).
  // The global board already contains every ranked attempt, so the friends
  // board is that board filtered to the viewer's friend set and re-ranked —
  // exact, and free of the write amplification. School/club/city key on
  // shared values, so those stay materialized server-side.
  if (input.scope === 'friends') return listFriendsLeaderboard(input)

  let query = supabase
    .from('leaderboard_entries')
    .select(
      'id, rank, user_id, attempt_id, attempt_type, gender, age_bracket, profiles!inner(display_name, school, club, city), attempts!inner(estimated_speed_mph, confidence_level, verification_status)',
    )
    .eq('scope', input.scope)
    .eq('attempt_type', input.attemptType)
    .eq('age_bracket', input.ageBracket)
    .eq('gender', input.gender)
    .order('rank', { ascending: true })

  // scope_key is null for global and friends (friends is resolved from the
  // friend graph server-side, so it has no name to key on).
  if (input.scopeKey) query = query.eq('scope_key', input.scopeKey)
  else query = query.is('scope_key', null)

  const { data, error } = await query
  if (error) throw error

  // PostgREST returns a many-to-one embed as an object, while supabase-js's
  // inference (and some relationship shapes) present it as a single-element
  // array. Normalizing tolerates both — getting this wrong throws on every
  // row, so it's not worth betting the whole screen on which shape arrives.
  return (data ?? []).flatMap((row) => {
    const profile = embedded<{ display_name: string; school: string | null; club: string | null; city: string | null }>(
      row.profiles,
    )
    const attempt = embedded<{
      estimated_speed_mph: number
      confidence_level: ConfidenceLevel
      verification_status: 'unverified' | 'verified' | 'flagged'
    }>(row.attempts)
    if (!profile || !attempt) return []
    return [{
      id: row.id,
      rank: row.rank,
      userId: row.user_id,
      attemptId: row.attempt_id,
      attemptType: row.attempt_type,
      gender: row.gender,
      ageBracket: row.age_bracket,
      displayName: profile.display_name,
      school: profile.school,
      club: profile.club,
      city: profile.city,
      estimatedSpeedMph: attempt.estimated_speed_mph,
      confidenceLevel: attempt.confidence_level,
      verificationStatus: attempt.verification_status,
    }]
  })
}

// See the note at the call site: accepts either the object PostgREST returns
// for a many-to-one embed or the single-element array supabase-js types it as.
function embedded<T>(value: unknown): T | null {
  if (!value) return null
  return (Array.isArray(value) ? (value[0] ?? null) : value) as T | null
}

// See the note in listLeaderboard for why this is derived rather than stored.
// The viewer is always included alongside their friends — a friends board that
// omits you gives you nothing to compare against.
async function listFriendsLeaderboard(
  input: ListLeaderboardInput,
): Promise<LeaderboardEntry[]> {
  const [{ data: session }, global] = await Promise.all([
    supabase.auth.getUser(),
    listLeaderboard({ ...input, scope: 'global', scopeKey: null }),
  ])

  const viewerId = session.user?.id
  const { data: friendRows, error } = await supabase.from('friendships').select('friend_id')
  if (error) throw error

  const circle = new Set<string>((friendRows ?? []).map((row) => row.friend_id))
  if (viewerId) circle.add(viewerId)

  return global
    .filter((entry) => circle.has(entry.userId))
    .map((entry, index) => ({ ...entry, rank: index + 1 }))
}

// Community report against a ranked entry (PRD §7.3's integrity requirement).
// Routed through the flag-entry Edge Function rather than a direct insert so
// the reported attempt also drops out of ranking contention pending review —
// a report button with no consequence isn't integrity tooling.
export async function reportEntry(leaderboardEntryId: string, reason: string): Promise<void> {
  const { error } = await supabase.functions.invoke('flag-entry', {
    body: { leaderboardEntryId, reason },
  })
  if (error) throw error
}
