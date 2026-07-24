// Loads a recorded clip into a detached <video> element so individual
// frames can be seeked to and drawn onto a canvas for manual ball-marking.
// Browser seek precision is approximate (codec/keyframe-dependent) — that
// imprecision is itself one of the things M0 is meant to surface, not
// something to hide behind a smoother abstraction.

export interface LoadedClip {
  video: HTMLVideoElement
  durationSeconds: number
  objectUrl: string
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
