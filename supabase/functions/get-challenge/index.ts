// Public read for a challenge link (PRD §7.5 / §10 mechanic #3).
//
// The whole point of a challenge link is that it opens for someone who has no
// account, so this is the one endpoint that serves attempt data to an
// unauthenticated caller. That makes the response shape the security boundary:
// it returns a fixed, hand-picked set of public-safe fields and nothing else.
// In particular it never returns video_path, user_id, or device metadata —
// the clip stays private (a challenge advertises a number, not footage), and
// the user id would let a caller enumerate someone's whole history.
//
// It reads with the service role because attempts are RLS-restricted to their
// owner; that's exactly why the field allow-list below is explicit rather than
// a `select('*')` with a delete-the-secrets pass afterwards.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// Called from a browser on the public challenge route, so it needs the same
// explicit CORS handling as the other custom functions (see submit-attempt).
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const body = await req.json().catch(() => ({}))
  const attemptId: string | undefined = body?.attemptId
  if (!attemptId) {
    return new Response('Missing attemptId', { status: 400, headers: corsHeaders })
  }

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data, error } = await supabaseAdmin
    .from('attempts')
    .select(
      'attempt_type, estimated_speed_mph, confidence_level, is_pr, created_at, verification_status, profiles!inner(display_name)',
    )
    .eq('id', attemptId)
    .maybeSingle()

  if (error || !data) {
    return new Response('Challenge not found', { status: 404, headers: corsHeaders })
  }

  // A flagged attempt is under review for being implausible or faked. Serving
  // it as a public challenge would amplify exactly what the flag is there to
  // contain, so it reads as "not found" until a human resolves it.
  if (data.verification_status === 'flagged') {
    return new Response('Challenge not available', { status: 404, headers: corsHeaders })
  }

  // deno-lint-ignore no-explicit-any
  const profileValue: any = data.profiles
  const profile = Array.isArray(profileValue) ? profileValue[0] : profileValue

  return Response.json(
    {
      displayName: profile?.display_name ?? 'A QuickSpike player',
      attemptType: data.attempt_type,
      estimatedSpeedMph: data.estimated_speed_mph,
      confidenceLevel: data.confidence_level,
      isPr: data.is_pr,
      createdAt: data.created_at,
    },
    { headers: corsHeaders },
  )
})
