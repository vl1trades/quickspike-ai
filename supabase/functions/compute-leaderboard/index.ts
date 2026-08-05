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
          .select(
            'id, user_id, estimated_speed_mph, profiles!inner(gender, age_bracket, school, club, city)',
          )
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

        // No transaction/lock around these delete+insert pairs: two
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

        // --- school / club / city (PRD §7.3 "Should Have" scopes) ---
        //
        // Each keys on a shared profile value, so one materialized row set
        // serves everyone in that school/club/city. The 'friends' scope is
        // deliberately NOT computed here: it's per-viewer, so materializing
        // it would mean one row set per user, rewritten on every submission.
        // It's derived at read time instead (see src/api/leaderboard.ts).
        for (const scope of ['school', 'club', 'city'] as const) {
          // Group the already-ranked attempts by their owner's value for this
          // field, so each distinct key gets its own contiguous ranking.
          const byKey = new Map<string, typeof ranked>()
          for (const attempt of ranked) {
            const key = embeddedProfile(attempt.profiles)?.[scope]
            if (!key) continue // no value set → not on this board at all
            const bucket = byKey.get(key)
            if (bucket) bucket.push(attempt)
            else byKey.set(key, [attempt])
          }

          await supabaseAdmin
            .from('leaderboard_entries')
            .delete()
            .eq('attempt_type', attemptType)
            .eq('gender', gender)
            .eq('age_bracket', ageBracket)
            .eq('scope', scope)

          const scopedRows = [...byKey.entries()].flatMap(([scopeKey, group]) =>
            group.map((attempt, index) => ({
              attempt_id: attempt.id,
              user_id: attempt.user_id,
              attempt_type: attemptType,
              gender,
              age_bracket: ageBracket,
              scope,
              scope_key: scopeKey,
              rank: index + 1,
            })),
          )

          if (scopedRows.length > 0) {
            await supabaseAdmin.from('leaderboard_entries').insert(scopedRows)
            totalWritten += scopedRows.length
          }
        }
      }
    }
  }

  return Response.json({ entriesWritten: totalWritten })
})

// PostgREST returns a many-to-one embed as an object, but supabase-js's type
// inference (and some versions/relationship shapes) present it as a
// single-element array. Normalizing here means a shape change can't silently
// drop everyone off the school/club/city boards — the failure would be
// invisible, since "no key" and "not on this board" look identical.
// deno-lint-ignore no-explicit-any
function embeddedProfile(value: any): Record<string, string | null> | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}
