import { supabase } from '../lib/supabaseClient'
import type { AgeBracket, Gender } from '../lib/profileTypes'

// The friend graph behind the Friends leaderboard scope (PRD §7.3) and the
// invite half of the growth loop.
//
// friendships is a directed table: a row means "user_id follows friend_id".
// Adding a friend writes only the caller's own row (RLS forbids writing
// someone else's), so following is one-directional and needs no accept step —
// the simplest thing that makes a Friends board work without building a
// request/approval inbox first.

export interface FriendProfile {
  id: string
  display_name: string
  school: string | null
  club: string | null
  city: string | null
  age_bracket: AgeBracket
  gender: Gender
}

export async function listFriends(): Promise<FriendProfile[]> {
  const { data, error } = await supabase
    .from('friendships')
    .select('profiles!friendships_friend_id_fkey(id, display_name, school, club, city, age_bracket, gender)')

  if (error) throw error
  // Embedded to-one relationships come back as arrays without a generated
  // Database type; each row has exactly one profile.
  return (data ?? []).flatMap((row) => row.profiles ?? [])
}

// Name search for adding friends. profiles is publicly readable (migration
// 0001), which is what makes this possible without an Edge Function — the
// selected columns are deliberately the same non-sensitive set already shown
// on a leaderboard row.
export async function searchProfiles(query: string, excludeIds: string[]): Promise<FriendProfile[]> {
  const trimmed = query.trim()
  if (trimmed.length < 2) return []

  let request = supabase
    .from('profiles')
    .select('id, display_name, school, club, city, age_bracket, gender')
    .ilike('display_name', `%${trimmed}%`)
    .limit(12)

  if (excludeIds.length > 0) request = request.not('id', 'in', `(${excludeIds.join(',')})`)

  const { data, error } = await request
  if (error) throw error
  return data ?? []
}

export async function addFriend(userId: string, friendId: string): Promise<void> {
  const { error } = await supabase
    .from('friendships')
    .insert({ user_id: userId, friend_id: friendId })
  if (error) throw error
}

export async function removeFriend(friendId: string): Promise<void> {
  // RLS scopes the delete to the caller's own rows, so no user_id filter is
  // needed here — but the friend_id one is, or this would unfriend everyone.
  const { error } = await supabase.from('friendships').delete().eq('friend_id', friendId)
  if (error) throw error
}
