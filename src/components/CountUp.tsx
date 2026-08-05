import { useEffect, useRef, useState } from 'react'

// Counts a number up to its final value. Used for the speed reveal, which the
// PRD calls out as the emotional peak of the whole loop (§12: "make the reveal
// feel good" — it's the moment people decide to share).
//
// Driven by requestAnimationFrame against elapsed wall-clock time rather than
// a fixed per-frame step, so the animation takes the same duration on a 60Hz
// and a 120Hz display instead of running twice as fast on the latter.

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

// Decelerating curve — fast out of the gate, long settle. The slow tail is
// what makes the final number feel arrived-at rather than cut off.
function easeOutExpo(t: number): number {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t)
}

export function CountUp({
  value,
  durationMs = 900,
  decimals = 0,
  className,
}: {
  value: number
  durationMs?: number
  decimals?: number
  className?: string
}) {
  const [displayed, setDisplayed] = useState(() => (prefersReducedMotion() ? value : 0))
  const frameRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (prefersReducedMotion()) {
      setDisplayed(value)
      return
    }

    // Animate from whatever is on screen right now, so a value that changes
    // mid-flight (unit toggle) continues smoothly instead of snapping to 0.
    const from = displayed
    const delta = value - from
    if (delta === 0) return

    const start = performance.now()
    const tick = (now: number) => {
      const elapsed = now - start
      const t = Math.min(1, elapsed / durationMs)
      setDisplayed(from + delta * easeOutExpo(t))
      if (t < 1) frameRef.current = requestAnimationFrame(tick)
    }
    frameRef.current = requestAnimationFrame(tick)

    return () => {
      if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current)
    }
    // `displayed` is deliberately not a dependency: including it would restart
    // the animation on every frame it sets. The value it's read for is only
    // needed as the starting point at the moment the target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, durationMs])

  return (
    <span className={`numeric ${className ?? ''}`}>{displayed.toFixed(decimals)}</span>
  )
}
