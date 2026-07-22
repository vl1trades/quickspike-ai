import { supabase } from '../lib/supabaseClient'

export type AttemptType = 'serve' | 'spike' | 'hit'
export type ConfidenceLevel = 'high' | 'low'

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
  if (error) throw error
  if (!data) throw new Error('No response from submit-attempt')
  return data.attempt
}

export async function getAttempt(id: string): Promise<Attempt> {
  const { data, error } = await supabase.from('attempts').select('*').eq('id', id).single()
  if (error) throw error
  return data
}
