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
