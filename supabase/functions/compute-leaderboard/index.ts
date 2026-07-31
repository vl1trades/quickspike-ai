// Recomputes leaderboard_entries from attempts. This is the ONLY writer of
// that table (clients have no insert/update policy on it — see migration
// 0001) so a submitted speed can never appear as a rank until it's passed
// through here. Called by submit-attempt (fire-and-forget, scoped to the
// submitter's own bracket) after every attempt; also safe to invoke on a
// schedule (Supabase Cron) for a full sweep, or manually.
//
// Server-to-server only — never called from a browser, so no CORS handling.
// It's still reachable at its public function URL though (Supabase's
// platform JWT gate accepts the anon key, which ships in the client bundle),
// so it requires a shared secret rather than relying on that gate alone.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const ATTEMPT_TYPES = ['serve', 'spike', 'hit'] as const
const AGE_BRACKETS = ['youth', 'high_school', 'adult'] as const
const GENDERS = ['male', 'female', 'unspecified'] as const

const RECOMPUTE_SECRET = Deno.env.get('LEADERBOARD_RECOMPUTE_SECRET')

interface RecomputeScope {
  attemptType?: (typeof ATTEMPT_TYPES)[number]
  ageBracket?: (typeof AGE_BRACKETS)[number]
  gender?: (typeof GENDERS)[number]
}

Deno.serve(async (req) => {
  const provided = req.headers.get('x-recompute-secret')
  if (!RECOMPUTE_SECRET || provided !== RECOMPUTE_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }

  // Optional scope narrows the sweep to one bracket (submit-attempt passes
  // the submitter's own bracket so a single attempt doesn't pay for all 27
  // combos); omit the body entirely for a full recompute (cron/manual).
  const scope: RecomputeScope = req.method === 'GET' ? {} : ((await req.json().catch(() => ({}))) ?? {})
  const attemptTypes = scope.attemptType ? [scope.attemptType] : ATTEMPT_TYPES
  const ageBrackets = scope.ageBracket ? [scope.ageBracket] : AGE_BRACKETS
  const genders = scope.gender ? [scope.gender] : GENDERS

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  let totalWritten = 0

  for (const attemptType of attemptTypes) {
    for (const ageBracket of ageBrackets) {
      for (const gender of genders) {
        // Best attempt per user within this fairness bracket (PRD §7.3):
        // segmented by attempt type, gender, and age bracket so a beginner
        // is never ranked directly against adult-elite numbers.
        const { data: attempts } = await supabaseAdmin
          .from('attempts')
          .select('id, user_id, estimated_speed_mph, profiles!inner(gender, age_bracket)')
          .eq('attempt_type', attemptType)
          .eq('verification_status', 'unverified') // 'flagged' attempts are excluded until reviewed
          .eq('profiles.gender', gender)
          .eq('profiles.age_bracket', ageBracket)
          .order('estimated_speed_mph', { ascending: false })

        if (!attempts || attempts.length === 0) continue

        const bestPerUser = new Map<string, (typeof attempts)[number]>()
        for (const attempt of attempts) {
          if (!bestPerUser.has(attempt.user_id)) bestPerUser.set(attempt.user_id, attempt)
        }

        const ranked = [...bestPerUser.values()].sort(
          (a, b) => b.estimated_speed_mph - a.estimated_speed_mph,
        )

        // No transaction/lock around this delete+insert pair: two
        // near-simultaneous recomputes for the same bracket (e.g. two
        // submissions landing close together) could interleave into a
        // brief empty read or duplicate rank rows. Accepted at beta
        // traffic — the next recompute self-heals it; not worth a lock for.
        await supabaseAdmin
          .from('leaderboard_entries')
          .delete()
          .eq('attempt_type', attemptType)
          .eq('gender', gender)
          .eq('age_bracket', ageBracket)
          .eq('scope', 'global')

        const rows = ranked.map((attempt, index) => ({
          attempt_id: attempt.id,
          user_id: attempt.user_id,
          attempt_type: attemptType,
          gender,
          age_bracket: ageBracket,
          scope: 'global' as const,
          scope_key: null,
          rank: index + 1,
        }))

        if (rows.length > 0) {
          await supabaseAdmin.from('leaderboard_entries').insert(rows)
          totalWritten += rows.length
        }
      }
    }
  }

  // Friends/school/club/city scopes follow the same per-bracket ranking
  // pattern, filtered to the relevant roster/friend-graph membership —
  // left out of this stub to keep the first pass readable.

  return Response.json({ entriesWritten: totalWritten })
})
