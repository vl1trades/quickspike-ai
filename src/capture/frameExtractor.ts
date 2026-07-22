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

export function loadClip(blob: Blob): Promise<LoadedClip> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const objectUrl = URL.createObjectURL(blob)
    video.src = objectUrl
    video.muted = true
    video.playsInline = true
    video.onloadedmetadata = () => resolve({ video, durationSeconds: video.duration, objectUrl })
    video.onerror = () => reject(new Error('Failed to load recorded clip'))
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
