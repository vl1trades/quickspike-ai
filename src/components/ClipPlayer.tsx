import { useEffect, useState } from 'react'
import { signedClipUrl } from '../api/storage'
import { Skeleton } from './Primitives'
import styles from './ClipPlayer.module.css'

// Plays back the clip behind an attempt. PRD §7.1 requires the source clip to
// be saved "so the user can review it alongside the number", §7.2 requires
// history to be "reviewable with the original clip", and §7.3 requires every
// leaderboard entry to link back to its clip for transparency — all three of
// those were storage-only until this component existed.
//
// The bucket is private (migration 0002), so playback goes through a
// short-lived signed URL minted per view rather than a public path.
export function ClipPlayer({ videoPath, poster }: { videoPath: string; poster?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setUrl(null)
    setError(null)

    signedClipUrl(videoPath)
      .then((signed) => {
        if (!cancelled) setUrl(signed)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the clip')
      })

    // The signed URL expires; re-requesting on every mount rather than caching
    // it avoids handing the user a dead link on a screen they left open.
    return () => {
      cancelled = true
    }
  }, [videoPath])

  if (error) {
    return <p className={styles.error}>{error}</p>
  }

  if (!url) {
    return <Skeleton height={200} radius={16} />
  }

  return (
    <video
      className={styles.video}
      src={url}
      controls
      playsInline
      preload="metadata"
      poster={poster}
    />
  )
}
