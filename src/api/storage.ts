import { supabase } from '../lib/supabaseClient'

// Path only needs its first segment to match auth.uid() to satisfy the
// storage policies in supabase/migrations/0002_storage_buckets.sql — the
// filename itself doesn't need to match an attempt id, so a fresh random
// name avoids any ordering dependency on the attempts row being created first.
export async function uploadClip(userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.webm`
  const { error } = await supabase.storage
    .from('attempt-clips')
    .upload(path, blob, { contentType: blob.type || 'video/webm' })
  if (error) throw error
  return path
}

// How long a playback URL stays valid. Long enough to watch a clip and scrub
// back through it, short enough that a URL leaking out of a screenshot or a
// browser history entry stops working quickly. The bucket itself is private
// (migration 0002) — this is the only way a clip is ever readable.
const CLIP_URL_TTL_SECONDS = 60 * 10

// Signed playback URL for a clip the caller is allowed to read. Storage RLS
// decides that: a user's own clips always resolve, anything else fails here
// rather than leaking a URL. Clips backing a public leaderboard entry go
// through the generate-share-card function instead, which mints its URL with
// the service role after checking the entry is actually ranked.
export async function signedClipUrl(videoPath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('attempt-clips')
    .createSignedUrl(videoPath, CLIP_URL_TTL_SECONDS)
  if (error) throw error
  if (!data?.signedUrl) throw new Error('Could not sign that clip URL')
  return data.signedUrl
}
