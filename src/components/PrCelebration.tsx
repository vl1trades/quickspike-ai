import { useEffect, useMemo, useState } from 'react'
import styles from './PrCelebration.module.css'

// The PR celebration moment (PRD §7.2 requires PRs to "trigger a
// notification/celebration state", and §10 #7 wants the share nudge to land at
// the emotional peak rather than at some random later time).
//
// Particles are plain absolutely-positioned divs animating transform+opacity —
// no canvas, no dependency. At this count that's well within what the
// compositor handles on a mid-range phone, and it inherits the app's reduced
// motion handling for free.

const PARTICLE_COUNT = 28
const LIFETIME_MS = 2600

interface Particle {
  id: number
  angle: number
  distance: number
  delay: number
  duration: number
  size: number
  color: string
}

const COLORS = ['var(--hot)', 'var(--gold)', 'var(--accent-bright)', 'var(--ink)']

function buildParticles(): Particle[] {
  return Array.from({ length: PARTICLE_COUNT }, (_, id) => ({
    id,
    // Spread around the full circle with a little jitter so the burst doesn't
    // look like a mechanically even starburst.
    angle: (id / PARTICLE_COUNT) * 360 + (Math.random() * 24 - 12),
    distance: 90 + Math.random() * 130,
    delay: Math.random() * 220,
    duration: 900 + Math.random() * 900,
    size: 5 + Math.random() * 7,
    color: COLORS[id % COLORS.length],
  }))
}

export function PrCelebration({ active }: { active: boolean }) {
  const [visible, setVisible] = useState(active)
  // Built once per mount: regenerating on re-render would restart every
  // particle's animation whenever the parent updates.
  const particles = useMemo(() => (active ? buildParticles() : []), [active])

  useEffect(() => {
    if (!active) return
    setVisible(true)
    // Unmount after the longest particle finishes so a decorative overlay
    // isn't left sitting on top of the screen intercepting nothing forever.
    const timer = setTimeout(() => setVisible(false), LIFETIME_MS)
    return () => clearTimeout(timer)
  }, [active])

  if (!active || !visible) return null

  return (
    <div className={styles.burst} aria-hidden="true">
      {particles.map((particle) => (
        <span
          key={particle.id}
          className={styles.particle}
          style={
            {
              '--angle': `${particle.angle}deg`,
              '--distance': `${particle.distance}px`,
              '--size': `${particle.size}px`,
              animationDelay: `${particle.delay}ms`,
              animationDuration: `${particle.duration}ms`,
              background: particle.color,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  )
}
