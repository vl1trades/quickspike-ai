import { useCallback, useRef, useState } from 'react'

export interface RecordedClip {
  blob: Blob
  settings: MediaTrackSettings
}

export interface CameraCapture {
  videoRef: React.RefObject<HTMLVideoElement | null>
  isPreviewing: boolean
  isRecording: boolean
  error: string | null
  startPreview: () => Promise<void>
  stopPreview: () => void
  startRecording: () => void
  stopRecording: () => Promise<RecordedClip | null>
}

// Browsers negotiate the closest frame rate they can actually deliver — there
// is no web API guarantee of 240fps. Requesting `ideal: 240` and then reading
// back the negotiated MediaTrackSettings is exactly the measurement M0 needs:
// it tells us what real devices actually grant a page, not what native camera
// APIs claim to support.
const IDEAL_FRAME_RATE = 240

export function useCameraCapture(): CameraCapture {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const startPreview = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          frameRate: { ideal: IDEAL_FRAME_RATE },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setIsPreviewing(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Camera access failed')
    }
  }, [])

  const stopPreview = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setIsPreviewing(false)
  }, [])

  const startRecording = useCallback(() => {
    if (!streamRef.current) return
    chunksRef.current = []
    const mimeType = pickSupportedMimeType()
    const recorder = new MediaRecorder(streamRef.current, mimeType ? { mimeType } : undefined)
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.start()
    recorderRef.current = recorder
    setIsRecording(true)
  }, [])

  const stopRecording = useCallback(async (): Promise<RecordedClip | null> => {
    const recorder = recorderRef.current
    const track = streamRef.current?.getVideoTracks()[0]
    if (!recorder || !track) return null

    const settings = track.getSettings()
    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunksRef.current, { type: recorder.mimeType }))
      recorder.stop()
    })
    setIsRecording(false)
    return { blob, settings }
  }, [])

  return {
    videoRef,
    isPreviewing,
    isRecording,
    error,
    startPreview,
    stopPreview,
    startRecording,
    stopRecording,
  }
}

function pickSupportedMimeType(): string | undefined {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
  return candidates.find((type) => MediaRecorder.isTypeSupported(type))
}
