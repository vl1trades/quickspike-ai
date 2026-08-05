import { supabase } from '../lib/supabaseClient'
import type { AgeBracket, Gender } from '../lib/profileTypes'

// See api/attempts for why these are defined in a pure module and re-exported.
export type { AgeBracket, Gender }

export interface Profile {
  id: string
  display_name: string
  gender: Gender
  age_bracket: AgeBracket
  school: string | null
  club: string | null
  city: string | null
  created_at: string
}

export interface CreateProfileInput {
  displayName: string
  ageBracket: AgeBracket
  gender?: Gender
  school?: string
  club?: string
  city?: string
}

export async function getMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw error
  return data
}

export async function createProfile(userId: string, input: CreateProfileInput): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      display_name: input.displayName,
      age_bracket: input.ageBracket,
      gender: input.gender ?? 'unspecified',
      school: input.school || null,
      club: input.club || null,
      city: input.city || null,
    })
    .select()
    .single()

  if (error) throw error
  return data
}

export interface UpdateProfileInput {
  displayName?: string
  gender?: Gender
  ageBracket?: AgeBracket
  school?: string | null
  club?: string | null
  city?: string | null
}

// School/club/city are what unlock the matching leaderboard scopes (PRD §7.3),
// so they need to be editable after onboarding — a user who joins a club later
// shouldn't have to recreate their account to appear on its board.
export async function updateProfile(userId: string, input: UpdateProfileInput): Promise<Profile> {
  const patch: Record<string, unknown> = {}
  if (input.displayName !== undefined) patch.display_name = input.displayName
  if (input.gender !== undefined) patch.gender = input.gender
  if (input.ageBracket !== undefined) patch.age_bracket = input.ageBracket
  // Empty strings become null so an emptied field actually clears the scope
  // rather than creating a board keyed on "".
  if (input.school !== undefined) patch.school = input.school || null
  if (input.club !== undefined) patch.club = input.club || null
  if (input.city !== undefined) patch.city = input.city || null

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select()
    .single()

  if (error) throw error
  return data
}
