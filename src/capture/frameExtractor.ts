// Loads a recorded clip into a detached <video> element so individual
// frames can be seeked to and drawn onto a canvas for manual ball-marking.
// Browser seek precision is approximate (codec/keyframe-dependent) — that
// imprecision is itself one of the things M0 is meant to surface, not
// something to hide behind a smoother abstraction.

import { estimateTimelineFrameRate } from '../inference/timeScale'

export interface LoadedClip {
  video: HTMLVideoElement
  durationSeconds: number
  objectUrl: string
}

// Minimal local typing for requestVideoFrameCallback so the code doesn't
// depend on the TS DOM lib version shipping it. Only the fields used here.
export interface VideoFrameMetadata {
  mediaTime: number
}
export type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: VideoFrameMetadata) => void,
  ) => number
}

// How long to wait for the duration-recovery seek (below) before giving up.
const DURATION_RECOVERY_TIMEOUT_MS = 3000
// A time safely past the end of any realistic clip; seeking here forces the
// browser to compute the true duration for MediaRecorder blobs that ship
// without one.
const SEEK_PAST_END_SECONDS = 1e7

export function loadClip(blob: Blob): Promise<LoadedClip> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const objectUrl = URL.createObjectURL(blob)
    video.src = objectUrl
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'

    let settled = false
    const finish = (durationSeconds: number) => {
      if (settled) return
      settled = true
      resolve({ video, durationSeconds, objectUrl })
    }

    video.onerror = () => {
      if (settled) return
      settled = true
      reject(new Error('Failed to load recorded clip'))
    }

    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(video.duration)
        return
      }

      // MediaRecorder-produced blobs commonly report duration as NaN or
      // Infinity, because the container header written during a live
      // recording omits it (the length isn't known when recording starts).
      // Desktop Chrome often backfills it; many mobile browsers do not, and
      // a NaN duration made the frame-scan loop's `t <= duration` condition
      // fail immediately — hence "scanned 0 frames". Force the browser to
      // resolve the real duration by seeking past the end (it clamps to the
      // true end and updates `.duration`), with a timeout so a browser that
      // refuses the trick can't hang the whole flow.
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked)
        const recovered = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
        video.currentTime = 0
        finish(recovered)
      }
      video.addEventListener('seeked', onSeeked)
      try {
        video.currentTime = SEEK_PAST_END_SECONDS
      } catch {
        video.removeEventListener('seeked', onSeeked)
        finish(0)
        return
      }
      setTimeout(() => {
        video.removeEventListener('seeked', onSeeked)
        finish(0)
      }, DURATION_RECOVERY_TIMEOUT_MS)
    }
  })
}

// How many presented frames to sample before deciding the timeline rate.
// The estimate only needs the smallest gap between consecutive frames, so a
// short run is plenty; the cost of a longer one is real wall-clock time in
// front of the user (see the playback rate below).
const TIMELINE_PROBE_FRAMES = 16
// Give up rather than stall the analysis if playback never starts or the
// clip is shorter than the probe wants.
const TIMELINE_PROBE_TIMEOUT_MS = 4000
// Play slower than real time for the same reason detectBallTrack does:
// requestVideoFrameCallback fires per *composited* frame, so a 240fps clip
// played at 1x on a 60Hz display only ever presents every 4th frame and would
// measure as 60fps. At 0.25x, 240 media-frames per second arrive at 60/s —
// slow enough for the display to present each one.
const TIMELINE_PROBE_PLAYBACK_RATE = 0.25

/**
 * Measures how fast the clip's own timeline advances, in frames per second.
 *
 * This is NOT necessarily the rate the footage was shot at — that's the whole
 * point (see inference/timeScale.ts). It's the denominator of the slow-motion
 * correction, and it has to be measured because the same 240fps Slo-Mo
 * recording reaches the browser as either a 30fps-timeline clip or a genuine
 * 240fps one depending on how it was exported.
 *
 * Runs no inference, so it keeps up with playback and sees essentially every
 * presented frame. Returns null on browsers without requestVideoFrameCallback
 * (there's no reliable per-frame timestamp to measure) or if playback fails;
 * callers fall back to an assumed rate.
 */
export async function measureTimelineFrameRate(clip: LoadedClip): Promise<number | null> {
  const video = clip.video as VideoWithFrameCallback
  const requestVideoFrameCallback = video.requestVideoFrameCallback?.bind(video)
  if (!requestVideoFrameCallback) return null

  const previousPlaybackRate = video.playbackRate
  const timestamps: number[] = []

  await new Promise<void>((resolve) => {
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      clearTimeout(timeoutId)
      video.pause()
      video.playbackRate = previousPlaybackRate
      video.currentTime = 0
      resolve()
    }
    const timeoutId = setTimeout(finish, TIMELINE_PROBE_TIMEOUT_MS)

    const onFrame = (_now: number, metadata: VideoFrameMetadata) => {
      if (finished) return
      timestamps.push(metadata.mediaTime)
      if (timestamps.length >= TIMELINE_PROBE_FRAMES || video.ended) {
        finish()
        return
      }
      requestVideoFrameCallback(onFrame)
    }

    video.onended = finish
    video.muted = true
    video.currentTime = 0
    video.playbackRate = TIMELINE_PROBE_PLAYBACK_RATE
    video
      .play()
      .then(() => requestVideoFrameCallback(onFrame))
      .catch(finish)
  })

  return estimateTimelineFrameRate(timestamps)
}

export function releaseClip(clip: LoadedClip): void {
  URL.revokeObjectURL(clip.objectUrl)
}

export function seekToTimestamp(video: HTMLVideoElement, seconds: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked)
      resolve()
    }
    video.addEventListener('seeked', onSeeked)
    video.currentTime = seconds
  })
}

export function drawFrameToCanvas(video: HTMLVideoElement, canvas: HTMLCanvasElement): void {
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
}
