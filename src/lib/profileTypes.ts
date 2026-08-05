// Profile vocabulary in a pure module, for the same reason as attemptTypes:
// the benchmark and leaderboard-scope helpers need these unions without
// pulling in the Supabase client. api/profiles re-exports them.

export type AgeBracket = 'youth' | 'high_school' | 'adult'
export type Gender = 'male' | 'female' | 'unspecified'

export const AGE_BRACKET_LABEL: Record<AgeBracket, string> = {
  youth: 'Youth',
  high_school: 'High school',
  adult: 'Adult',
}

// Leaderboard scopes from PRD §7.3. 'global' and 'friends' are the Must-Have
// pair; the last three are Should-Have and depend on the user having filled in
// the matching profile field, which is why each carries the profile key it
// reads from.
export type LeaderboardScope = 'global' | 'friends' | 'school' | 'club' | 'city'

export const LEADERBOARD_SCOPES: LeaderboardScope[] = [
  'global',
  'friends',
  'school',
  'club',
  'city',
]

export const SCOPE_LABEL: Record<LeaderboardScope, string> = {
  global: 'Global',
  friends: 'Friends',
  school: 'School',
  club: 'Club',
  city: 'City',
}

// Which profile field supplies the scope_key for a scope. Global and friends
// don't key off a profile field at all (friends is resolved from the friend
// graph server-side), so they map to null.
export const SCOPE_PROFILE_FIELD: Record<LeaderboardScope, 'school' | 'club' | 'city' | null> = {
  global: null,
  friends: null,
  school: 'school',
  club: 'club',
  city: 'city',
}
