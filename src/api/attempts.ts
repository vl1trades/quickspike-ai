import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabaseClient'
import type { AttemptType, ConfidenceLevel } from '../lib/attemptTypes'

// Re-exported so the many existing `import type { AttemptType } from
// '../api/attempts'` call sites keep working; the definitions themselves live
// in lib/attemptTypes so pure modules can use them without this file's
// Supabase import.
export type { AttemptType, ConfidenceLevel }

export interface Attempt {
  id: string
  user_id: string
  attempt_type: AttemptType
  estimated_speed_mph: number
  confidence_level: ConfidenceLevel
  video_path: string
  device_frame_rate: number | null
  is_pr: boolean
  verification_status: 'unverified' | 'verified' | 'flagged'
  created_at: string
}

export interface SubmitAttemptInput {
  attemptType: AttemptType
  estimatedSpeedMph: number
  confidenceLevel: ConfidenceLevel
  videoPath: string
  deviceFrameRate?: number
}

// Routed through the submit-attempt Edge Function rather than a direct
// table insert — that's where rate-limiting, outlier-flagging, and PR
// detection live (supabase/functions/submit-attempt/index.ts). The
// authenticated Supabase client attaches the session's Authorization header
// automatically.
export async function submitAttempt(input: SubmitAttemptInput): Promise<Attempt> {
  const { data, error } = await supabase.functions.invoke<{ attempt: Attempt }>('submit-attempt', {
    body: input,
  })
  if (error) {
    // supabase-js collapses any non-2xx into a generic "returned a non-2xx
    // status code". Read the actual status/body so the user (and we) see the
    // real reason instead of a mystery.
    if (error instanceof FunctionsHttpError) {
      const status: number | undefined = error.context?.status
      const serverMessage: string = await error.context.text().catch(() => '')
      if (status === 429) {
        throw new Error('Give it a few seconds between recordings, then try again.')
      }
      if (status === 400) {
        throw new Error(
          serverMessage.includes('plausible')
            ? 'That reading came out implausibly high — likely a tracking glitch. Record it again.'
            : serverMessage || 'The attempt was rejected.',
        )
      }
      throw new Error(serverMessage || `Submit failed (status ${status ?? 'unknown'}).`)
    }
    throw error
  }
  if (!data) throw new Error('No response from submit-attempt')
  return data.attempt
}

export async function getAttempt(id: string): Promise<Attempt> {
  const { data, error } = await supabase.from('attempts').select('*').eq('id', id).single()
  if (error) throw error
  return data
}

// All of the signed-in user's attempts, newest first. RLS already restricts
// this to the caller's own rows (see migration 0001), so no explicit user
// filter is needed — but we order server-side so the Progress screen doesn't
// have to.
export async function listMyAttempts(): Promise<Attempt[]> {
  const { data, error } = await supabase
    .from('attempts')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}
