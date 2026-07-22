// Recomputes leaderboard_entries from attempts. This is the ONLY writer of
// that table (clients have no insert/update policy on it — see migration
// 0001) so a submitted speed can never appear as a rank until it's passed
// through here. Intended to run on a schedule (Supabase Cron) and/or be
// invoked right after submit-attempt for the affected scope.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const ATTEMPT_TYPES = ['serve', 'spike', 'hit'] as const
const AGE_BRACKETS = ['youth', 'high_school', 'adult'] as const
const GENDERS = ['male', 'female', 'unspecified'] as const

Deno.serve(async (_req) => {
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  let totalWritten = 0

  for (const attemptType of ATTEMPT_TYPES) {
    for (const ageBracket of AGE_BRACKETS) {
      for (const gender of GENDERS) {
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
