import { supabase } from '../lib/supabaseClient'

export type AgeBracket = 'youth' | 'high_school' | 'adult'
export type Gender = 'male' | 'female' | 'unspecified'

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
