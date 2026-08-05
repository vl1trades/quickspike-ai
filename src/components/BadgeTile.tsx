import type { BadgeDefinition, BadgeGroup } from '../lib/badges'
import styles from './BadgeTile.module.css'

// A single trophy-case tile (PRD §7.4). Locked badges are shown rather than
// hidden — a visible, greyed-out "45 mph serve" is a goal; an empty grid is
// just an empty grid.

const GROUP_GLYPH: Record<BadgeGroup, string> = {
  speed: '⚡',
  streak: '🔥',
  volume: '🏐',
  record: '★',
}

export function BadgeTile({
  badge,
  unlocked,
  unlockedAt,
  style,
}: {
  badge: BadgeDefinition
  unlocked: boolean
  unlockedAt?: string
  style?: React.CSSProperties
}) {
  return (
    <div
      className={`${styles.tile} ${unlocked ? styles[`tier_${badge.tier}` as const] : styles.locked}`}
      style={style}
      title={badge.description}
    >
      <div className={styles.glyph} aria-hidden="true">
        {GROUP_GLYPH[badge.group]}
      </div>
      <div className={styles.name}>{badge.name}</div>
      <div className={styles.meta}>
        {unlocked
          ? unlockedAt
            ? new Date(unlockedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
            : 'Unlocked'
          : 'Locked'}
      </div>
    </div>
  )
}
