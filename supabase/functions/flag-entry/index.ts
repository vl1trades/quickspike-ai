// Records a user-submitted report against a leaderboard entry. This closes
// the loop the PRD requires (§7.3/§11.5): a report button is only real
// integrity tooling if something reviews the reports, so flagged entries
// also get pulled out of ranking contention here, pending admin review.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// See submit-attempt/index.ts for why every response needs these headers:
// browser calls to a custom Edge Function trigger a CORS preflight that a
// user-deployed function must answer itself.
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface FlagEntryBody {
  leaderboardEntryId: string
  reason: string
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

  const body: FlagEntryBody = await req.json()
  if (!body.leaderboardEntryId || !body.reason?.trim()) {
    return new Response('Missing leaderboardEntryId or reason', { status: 400, headers: corsHeaders })
  }

  const { error: flagError } = await supabaseAdmin.from('flags').insert({
    leaderboard_entry_id: body.leaderboardEntryId,
    reported_by: userData.user.id,
    reason: body.reason.trim(),
  })
  if (flagError) {
    return new Response(flagError.message, { status: 500, headers: corsHeaders })
  }

  // Pull the underlying attempt out of ranking contention immediately —
  // it's restored (or permanently removed) once an admin resolves the flag,
  // not left visible while under review.
  const { data: entry } = await supabaseAdmin
    .from('leaderboard_entries')
    .select('attempt_id')
    .eq('id', body.leaderboardEntryId)
    .single()

  if (entry) {
    await supabaseAdmin
      .from('attempts')
      .update({ verification_status: 'flagged' })
      .eq('id', entry.attempt_id)
  }

  return Response.json({ ok: true }, { headers: corsHeaders })
})
