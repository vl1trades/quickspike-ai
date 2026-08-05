// Receives a client-computed speed estimate + uploaded clip reference and
// commits it server-side. Client inference results are never trusted as-is:
// this function rate-limits submissions, runs an outlier check against the
// user's own history, and only then writes the attempt (using the service
// role, which bypasses RLS — this is the one place allowed to do so).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const MIN_SECONDS_BETWEEN_ATTEMPTS = 3
const OUTLIER_STD_DEV_THRESHOLD = 3

// Browser calls to a custom Edge Function trigger a CORS preflight (the
// supabase-js client attaches non-simple headers like Authorization/apikey).
// Supabase's managed Auth/REST endpoints handle this automatically; a
// user-deployed function does not unless it does so itself — every response,
// including the OPTIONS preflight and error paths, needs these headers or
// the browser blocks the response before the caller ever sees it.
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface SubmitAttemptBody {
  attemptType: 'serve' | 'spike' | 'hit'
  estimatedSpeedMph: number
  confidenceLevel: 'high' | 'low'
  videoPath: string
  deviceFrameRate?: number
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
  const userId = userData.user.id

  const body: SubmitAttemptBody = await req.json()
  if (body.estimatedSpeedMph <= 0 || body.estimatedSpeedMph > 150) {
    return new Response('Speed out of plausible range', { status: 400, headers: corsHeaders })
  }

  // Rate limit: block rapid-fire submissions from a single account.
  const { data: recent } = await supabaseAdmin
    .from('attempts')
    .select('created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)

  if (recent && recent.length > 0) {
    const secondsSinceLast = (Date.now() - new Date(recent[0].created_at).getTime()) / 1000
    if (secondsSinceLast < MIN_SECONDS_BETWEEN_ATTEMPTS) {
      return new Response('Submitting too fast', { status: 429, headers: corsHeaders })
    }
  }

  // Outlier check vs. the user's own history for this attempt type. A wildly
  // out-of-family reading gets flagged for review rather than silently
  // ranked — this is the leaderboard-integrity backstop from the plan, since
  // the speed value itself is client-computed and therefore spoofable.
  const { data: history } = await supabaseAdmin
    .from('attempts')
    .select('estimated_speed_mph')
    .eq('user_id', userId)
    .eq('attempt_type', body.attemptType)

  const priorSpeeds = history?.map((r) => r.estimated_speed_mph) ?? []
  const verificationStatus = isOutlier(priorSpeeds, body.estimatedSpeedMph) ? 'flagged' : 'unverified'

  // PR detection (PRD §7.2): server-computed against the user's own history
  // for this attempt type, not left to the client to self-report.
  const previousBest = priorSpeeds.length > 0 ? Math.max(...priorSpeeds) : null
  const isPr = previousBest === null || body.estimatedSpeedMph > previousBest

  const { data: inserted, error: insertError } = await supabaseAdmin
    .from('attempts')
    .insert({
      user_id: userId,
      attempt_type: body.attemptType,
      estimated_speed_mph: body.estimatedSpeedMph,
      confidence_level: body.confidenceLevel,
      video_path: body.videoPath,
      device_frame_rate: body.deviceFrameRate,
      verification_status: verificationStatus,
      is_pr: isPr,
    })
    .select()
    .single()

  if (insertError) {
    return new Response(insertError.message, { status: 500, headers: corsHeaders })
  }

  // Streaks and badges are recomputed here, with the service role, for the
  // same reason the speed itself isn't trusted from the client: a client that
  // could award its own badges could award itself anything. Both are derived
  // from the attempts table rather than incremented, so they self-heal if a
  // write is ever missed.
  const streak = await updateStreak(supabaseAdmin, userId)
  const newBadges = await awardBadges(supabaseAdmin, userId, streak.currentStreakDays)

  // Refresh the leaderboard for just this attempt's bracket, without making
  // the submitter wait for it — recompute-leaderboard's per-bracket sweep is
  // several sequential DB round trips, no benefit to this request blocking
  // on it. `verified` attempts never happen today (see submit-attempt's own
  // header comment), and `flagged` attempts are excluded there anyway, so
  // there's no need to skip this call when the attempt was flagged.
  const recomputeSecret = Deno.env.get('LEADERBOARD_RECOMPUTE_SECRET')
  if (recomputeSecret) {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('gender, age_bracket')
      .eq('id', userId)
      .single()

    if (profile) {
      const recompute = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/compute-leaderboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-recompute-secret': recomputeSecret },
        body: JSON.stringify({
          attemptType: body.attemptType,
          gender: profile.gender,
          ageBracket: profile.age_bracket,
        }),
      })
      // @ts-ignore -- EdgeRuntime is a Supabase Edge Runtime global, not a Deno stdlib type.
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(recompute)
      else recompute.catch(() => {})
    }
  }

  // newBadges lets the client celebrate an unlock at the moment it happens
  // (PRD §10 #7: share prompts belong at the emotional peak, not later).
  return Response.json({ attempt: inserted, streak, newBadges }, { headers: corsHeaders })
})

function isOutlier(history: number[], candidate: number): boolean {
  if (history.length < 3) return false
  const mean = history.reduce((a, b) => a + b, 0) / history.length
  const variance = history.reduce((a, b) => a + (b - mean) ** 2, 0) / history.length
  const stdDev = Math.sqrt(variance)
  if (stdDev === 0) return false
  return Math.abs(candidate - mean) / stdDev > OUTLIER_STD_DEV_THRESHOLD
}

// ---------------------------------------------------------------------------
// Streaks & badges (PRD §7.4)
//
// The badge thresholds below MIRROR src/lib/badges.ts, which the UI uses to
// render names and "progress toward next badge". This copy is authoritative —
// it's the one that decides what gets written. Change one, change both; each
// file's header points at the other.
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000

const SPEED_MILESTONES_MPH: Record<string, number[]> = {
  serve: [25, 35, 45, 55, 65],
  spike: [30, 40, 50, 60, 70],
  hit: [20, 30, 40, 50, 60],
}
const STREAK_MILESTONES_DAYS = [3, 7, 14, 30]
const VOLUME_MILESTONES = [1, 10, 50, 100]
const RECORD_MILESTONES = [1, 5, 25]

interface StreakResult {
  currentStreakDays: number
  longestStreakDays: number
}

// UTC-based day arithmetic on local calendar keys: a local-midnight + 24h step
// lands an hour off across a DST change and would silently break a streak.
function toDateKey(iso: string): string {
  const date = new Date(iso)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function keyToUtcMs(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

// deno-lint-ignore no-explicit-any
async function updateStreak(admin: any, userId: string): Promise<StreakResult> {
  const { data: rows } = await admin
    .from('attempts')
    .select('created_at')
    .eq('user_id', userId)

  const keys = [
    ...new Set(((rows ?? []) as { created_at: string }[]).map((r) => toDateKey(r.created_at))),
  ].sort()

  if (keys.length === 0) return { currentStreakDays: 0, longestStreakDays: 0 }

  let longest = 1
  let run = 1
  for (let i = 1; i < keys.length; i++) {
    run = keyToUtcMs(keys[i]) - keyToUtcMs(keys[i - 1]) === DAY_MS ? run + 1 : 1
    if (run > longest) longest = run
  }

  // This runs right after inserting an attempt, so the last key IS today and
  // the current streak is simply the run ending at it.
  let current = 1
  for (let i = keys.length - 1; i > 0; i--) {
    if (keyToUtcMs(keys[i]) - keyToUtcMs(keys[i - 1]) !== DAY_MS) break
    current++
  }
  longest = Math.max(longest, current)

  await admin.from('streaks').upsert(
    {
      user_id: userId,
      current_streak_days: current,
      longest_streak_days: longest,
      last_attempt_date: keys[keys.length - 1],
    },
    { onConflict: 'user_id' },
  )

  return { currentStreakDays: current, longestStreakDays: longest }
}

// Returns only the badges newly unlocked by this attempt, so the client can
// celebrate them. Existing rows are left alone (the unique constraint on
// (user_id, badge_key) is the backstop).
// deno-lint-ignore no-explicit-any
async function awardBadges(admin: any, userId: string, currentStreakDays: number): Promise<string[]> {
  const { data: attemptRows } = await admin
    .from('attempts')
    .select('attempt_type, estimated_speed_mph, is_pr')
    .eq('user_id', userId)

  const attempts = (attemptRows ?? []) as {
    attempt_type: string
    estimated_speed_mph: number
    is_pr: boolean
  }[]

  const bestByType: Record<string, number> = {}
  let prCount = 0
  for (const attempt of attempts) {
    const current = bestByType[attempt.attempt_type]
    if (current === undefined || attempt.estimated_speed_mph > current) {
      bestByType[attempt.attempt_type] = attempt.estimated_speed_mph
    }
    if (attempt.is_pr) prCount++
  }

  const earned: string[] = []
  for (const [type, milestones] of Object.entries(SPEED_MILESTONES_MPH)) {
    const best = bestByType[type]
    if (best === undefined) continue
    for (const mph of milestones) if (best >= mph) earned.push(`speed_${type}_${mph}`)
  }
  for (const days of STREAK_MILESTONES_DAYS) {
    if (currentStreakDays >= days) earned.push(`streak_${days}`)
  }
  for (const count of VOLUME_MILESTONES) {
    if (attempts.length >= count) earned.push(`volume_${count}`)
  }
  for (const count of RECORD_MILESTONES) {
    if (prCount >= count) earned.push(`record_${count}`)
  }

  if (earned.length === 0) return []

  const { data: existingRows } = await admin
    .from('badges')
    .select('badge_key')
    .eq('user_id', userId)

  const already = new Set(((existingRows ?? []) as { badge_key: string }[]).map((r) => r.badge_key))
  const fresh = earned.filter((key) => !already.has(key))
  if (fresh.length === 0) return []

  await admin
    .from('badges')
    .insert(fresh.map((badge_key) => ({ user_id: userId, badge_key })))

  return fresh
}
