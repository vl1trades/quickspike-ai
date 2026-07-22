// Receives a client-computed speed estimate + uploaded clip reference and
// commits it server-side. Client inference results are never trusted as-is:
// this function rate-limits submissions, runs an outlier check against the
// user's own history, and only then writes the attempt (using the service
// role, which bypasses RLS — this is the one place allowed to do so).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const MIN_SECONDS_BETWEEN_ATTEMPTS = 5
const OUTLIER_STD_DEV_THRESHOLD = 3

interface SubmitAttemptBody {
  attemptType: 'serve' | 'spike' | 'hit'
  estimatedSpeedMph: number
  confidenceLevel: 'high' | 'low'
  videoPath: string
  deviceFrameRate?: number
}

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return new Response('Missing Authorization header', { status: 401 })
  }

  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(
    authHeader.replace('Bearer ', ''),
  )
  if (userError || !userData.user) {
    return new Response('Invalid session', { status: 401 })
  }
  const userId = userData.user.id

  const body: SubmitAttemptBody = await req.json()
  if (body.estimatedSpeedMph <= 0 || body.estimatedSpeedMph > 150) {
    return new Response('Speed out of plausible range', { status: 400 })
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
      return new Response('Submitting too fast', { status: 429 })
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
    return new Response(insertError.message, { status: 500 })
  }

  return Response.json({ attempt: inserted })
})

function isOutlier(history: number[], candidate: number): boolean {
  if (history.length < 3) return false
  const mean = history.reduce((a, b) => a + b, 0) / history.length
  const variance = history.reduce((a, b) => a + (b - mean) ** 2, 0) / history.length
  const stdDev = Math.sqrt(variance)
  if (stdDev === 0) return false
  return Math.abs(candidate - mean) / stdDev > OUTLIER_STD_DEV_THRESHOLD
}
