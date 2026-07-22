// Generates a signed URL for an attempt's clip (for the Speed Card / share
// flow, PRD §7.5) without ever exposing the private "attempt-clips" bucket
// publicly. Ownership is verified before a signed URL is issued so a user
// can't mint links to someone else's clip by guessing an attempt id.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const SIGNED_URL_TTL_SECONDS = 60 * 10

// See submit-attempt/index.ts for why every response needs these headers:
// browser calls to a custom Edge Function trigger a CORS preflight that a
// user-deployed function must answer itself.
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return new Response('Missing Authorization header', { status: 401, headers: corsHeaders })
  }

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(
    authHeader.replace('Bearer ', ''),
  )
  if (userError || !userData.user) {
    return new Response('Invalid session', { status: 401, headers: corsHeaders })
  }

  const { attemptId } = await req.json()
  const { data: attempt, error: attemptError } = await supabaseAdmin
    .from('attempts')
    .select('video_path, user_id, estimated_speed_mph, is_pr, attempt_type')
    .eq('id', attemptId)
    .single()

  if (attemptError || !attempt) {
    return new Response('Attempt not found', { status: 404, headers: corsHeaders })
  }

  // A user can share their own attempt, or (once verified) a leaderboard
  // entry's clip for public transparency (PRD §7.3 acceptance criteria) —
  // the latter is intentionally left as a follow-up: this stub only covers
  // "share my own result," the primary V1 growth-loop path.
  if (attempt.user_id !== userData.user.id) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders })
  }

  const { data: signed, error: signError } = await supabaseAdmin.storage
    .from('attempt-clips')
    .createSignedUrl(attempt.video_path, SIGNED_URL_TTL_SECONDS)

  if (signError || !signed) {
    return new Response(signError?.message ?? 'Could not sign clip URL', { status: 500, headers: corsHeaders })
  }

  return Response.json(
    {
      clipUrl: signed.signedUrl,
      speedMph: attempt.estimated_speed_mph,
      isPr: attempt.is_pr,
      attemptType: attempt.attempt_type,
    },
    { headers: corsHeaders },
  )
})
