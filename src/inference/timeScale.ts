// Undoing baked-in slow motion.
//
// A clip's *timeline* frame rate — how fast `mediaTime` advances from one
// presented frame to the next — is not necessarily the rate the footage was
// *captured* at. iPhone Slo-Mo is the case that matters here: 240 captured
// frames get laid out on a 30fps timeline, so the clip plays back 8x slowed
// and `mediaTime` overstates real elapsed time by 8x. Speed is distance over
// time, so an uncorrected reading of that clip comes out 8x LOW.
//
// The correction is one multiplier applied to every timestamp:
//
//   realSeconds = mediaTime * (timelineFrameRate / captureFrameRate)
//
// Crucially, a clip exported at its true 240fps needs no correction at all
// (timeline === capture -> scale 1). Both export shapes exist in the wild —
// what a phone hands the browser through a file picker depends on the OS and
// how the clip was shared — and the user has no way to tell them apart. So
// the timeline rate is MEASURED from the clip (see measureTimelineFrameRate
// in capture/frameExtractor.ts) and only the capture rate is declared.

// The rates real cameras actually shoot at. A measurement lands near one of
// these; snapping absorbs the small error from a handful of frame deltas
// (e.g. 29.97 -> 30) so the resulting scale is a clean ratio.
export const STANDARD_FRAME_RATES = [24, 25, 30, 48, 50, 60, 120, 240]

// How far off a standard rate an estimate can be and still snap to it. The
// standard rates are far enough apart (relatively) that 12% never makes two
// of them ambiguous, while comfortably covering NTSC rates and a stray
// dropped frame's worth of error.
const SNAP_TOLERANCE = 0.12

// A gap shorter than this between "consecutive" frames isn't a real
// inter-frame interval — it's the same presented frame reported twice, and
// taking it at face value would imply an absurd timeline rate.
const MIN_PLAUSIBLE_FRAME_DELTA_SECONDS = 1 / 1000

export function snapToStandardFrameRate(frameRate: number): number {
  let closest = frameRate
  let closestError = Infinity
  for (const candidate of STANDARD_FRAME_RATES) {
    const error = Math.abs(candidate - frameRate) / candidate
    if (error < closestError) {
      closest = candidate
      closestError = error
    }
  }
  return closestError <= SNAP_TOLERANCE ? closest : frameRate
}

/**
 * Infers a clip's timeline frame rate from the presentation timestamps of a
 * run of frames.
 *
 * Uses the MINIMUM gap rather than the mean or median, because the error here
 * is one-sided: consecutive presented frames are always some whole number of
 * frame intervals apart, so a dropped frame can only ever inflate a gap,
 * never shrink one. The smallest observed gap is therefore the best available
 * estimate of the true interval, and averaging would bias the rate downward
 * in exactly the high-fps case this exists to detect. Sub-millisecond gaps
 * are discarded first as duplicate callbacks.
 *
 * Returns null when there aren't enough usable gaps to say anything.
 */
export function estimateTimelineFrameRate(frameTimestamps: number[]): number | null {
  const sorted = [...frameTimestamps].sort((a, b) => a - b)
  let smallestGap = Infinity
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1]
    if (gap >= MIN_PLAUSIBLE_FRAME_DELTA_SECONDS && gap < smallestGap) {
      smallestGap = gap
    }
  }
  if (!Number.isFinite(smallestGap)) return null
  return snapToStandardFrameRate(1 / smallestGap)
}

/**
 * The multiplier that converts a clip's media timestamps into real elapsed
 * seconds. 1 means the clip plays at the speed it was shot (no correction);
 * 1/8 means eight captured frames occupy each timeline frame's worth of time,
 * i.e. 240fps footage baked onto a 30fps timeline.
 *
 * Returns 1 for anything nonsensical — unmeasurable rates, or a capture rate
 * below the timeline rate, which would be a sped-up timelapse rather than the
 * slow motion this corrects. Guessing a correction from bad inputs would
 * silently scale every speed the app reports, so the safe answer is to leave
 * the timestamps alone.
 */
export function slowMotionTimeScale(
  timelineFrameRate: number | null,
  captureFrameRate: number | null,
): number {
  if (!timelineFrameRate || !captureFrameRate) return 1
  if (!Number.isFinite(timelineFrameRate) || !Number.isFinite(captureFrameRate)) return 1
  if (timelineFrameRate <= 0 || captureFrameRate <= 0) return 1
  if (captureFrameRate <= timelineFrameRate) return 1
  return timelineFrameRate / captureFrameRate
}
