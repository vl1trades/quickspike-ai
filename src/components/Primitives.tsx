// Small shared UI atoms. Grouped in one module because each is a handful of
// lines and they're almost always imported together; the bigger pieces
// (Sheet, ClipPlayer, PrCelebration, AttemptCard) keep their own files.

import type { ReactNode } from 'react'
import styles from './Primitives.module.css'

// --- loading -------------------------------------------------------------

// A shimmering placeholder shaped like the content it stands in for, rather
// than a spinner — it keeps the layout from jumping when data lands, which is
// most of what makes a screen feel fast.
export function Skeleton({
  height = 64,
  width,
  radius,
}: {
  height?: number | string
  width?: number | string
  radius?: number
}) {
  return (
    <div
      className={styles.skeleton}
      style={{ height, width: width ?? '100%', borderRadius: radius ?? 'var(--r-md)' }}
      aria-hidden="true"
    />
  )
}

// --- structure -----------------------------------------------------------

// Section title with an optional trailing action, matching the "Scores /
// See All" pattern the reference design uses to make a long screen scannable.
export function SectionHeader({
  title,
  action,
  onAction,
  actionHref,
}: {
  title: string
  action?: string
  onAction?: () => void
  actionHref?: string
}) {
  return (
    <div className={styles.sectionHeader}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {action && actionHref && (
        <a className={styles.sectionAction} href={actionHref}>
          {action}
        </a>
      )}
      {action && !actionHref && onAction && (
        <button type="button" className={styles.sectionAction} onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  )
}

export function Card({
  children,
  className,
  interactive,
}: {
  children: ReactNode
  className?: string
  interactive?: boolean
}) {
  return (
    <div className={`${styles.card} ${interactive ? styles.cardInteractive : ''} ${className ?? ''}`}>
      {children}
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className={styles.empty}>
      <div className={styles.emptyGlyph} aria-hidden="true" />
      <h3 className={styles.emptyTitle}>{title}</h3>
      <p className={styles.emptyBody}>{body}</p>
      {action}
    </div>
  )
}

// --- chips ---------------------------------------------------------------

export interface ChipOption<T extends string> {
  value: T
  label: string
  /** Renders a dimmed, unselectable chip — used for leaderboard scopes the
   *  user hasn't filled in the profile field for yet. */
  disabled?: boolean
  hint?: string
}

// Horizontally scrolling filter row. The active chip is driven by a CSS
// transition rather than a layout animation so it stays smooth while the row
// itself is being scrolled.
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ChipOption<T>[]
  value: T
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div className={styles.chipRow} role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          disabled={option.disabled}
          title={option.hint}
          className={`${styles.chip} ${value === option.value ? styles.chipActive : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// --- labels --------------------------------------------------------------

export type PillTone = 'neutral' | 'accent' | 'hot' | 'gold' | 'good' | 'critical'

export function Pill({
  children,
  tone = 'neutral',
  icon,
}: {
  children: ReactNode
  tone?: PillTone
  icon?: ReactNode
}) {
  return (
    <span className={`${styles.pill} ${styles[`tone_${tone}`]}`}>
      {icon}
      {children}
    </span>
  )
}

// --- buttons -------------------------------------------------------------

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled,
  type = 'button',
  full,
  icon,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  disabled?: boolean
  type?: 'button' | 'submit'
  full?: boolean
  icon?: ReactNode
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${styles.button} ${styles[variant]} ${full ? styles.full : ''}`}
    >
      {icon}
      {children}
    </button>
  )
}

// --- progress ------------------------------------------------------------

// Thin horizontal meter, used for "progress toward the next badge". The fill
// transitions on width so it animates in when a value first arrives.
export function ProgressBar({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'gold' }) {
  const clamped = Math.max(0, Math.min(1, value))
  return (
    <div
      className={styles.progressTrack}
      role="progressbar"
      aria-valuenow={Math.round(clamped * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`${styles.progressFill} ${tone === 'gold' ? styles.progressGold : ''}`}
        style={{ width: `${clamped * 100}%` }}
      />
    </div>
  )
}
