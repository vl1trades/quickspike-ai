import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { StatsProvider, useStats } from '../lib/StatsContext'
import { PageTransition } from './PageTransition'
import { UnitToggle } from './UnitToggle'
import styles from './AppShell.module.css'

// Persistent chrome for every screen behind RequireProfile — must stay nested
// inside RequireAuth > RequireProfile in App.tsx so the nav never renders for
// a signed-out or profile-less user.
//
// Layout follows the reference design: a sticky top bar carrying identity and
// global controls, and a floating bottom nav whose centre slot is the app's
// one primary action. Record gets that slot because the entire product loop
// starts there (PRD §12's sub-60-second capture-to-result) — burying it as a
// peer tab would put the main verb behind the same tap cost as a settings page.

const LEFT_ITEMS = [
  { to: '/home', label: 'Home', icon: HomeIcon },
  { to: '/progress', label: 'Progress', icon: ProgressIcon },
]

const RIGHT_ITEMS = [
  { to: '/leaderboard', label: 'Ranks', icon: LeaderboardIcon },
  { to: '/profile', label: 'Profile', icon: ProfileIcon },
]

export function AppShell() {
  return (
    <StatsProvider>
      <ShellChrome />
    </StatsProvider>
  )
}

function ShellChrome() {
  const { streak } = useStats()
  const { pathname } = useLocation()
  // The record flow is full-bleed and owns the whole viewport while the camera
  // is live; the nav would sit on top of the shutter control.
  const immersive = pathname.startsWith('/record')

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <span className={styles.wordmark}>
          Quick<span className={styles.wordmarkAccent}>Spike</span>
        </span>

        <div className={styles.topActions}>
          {streak.currentDays > 0 && (
            <span
              className={`${styles.streak} ${streak.atRisk ? styles.streakAtRisk : ''}`}
              title={
                streak.atRisk
                  ? 'Record today to keep the streak going'
                  : `${streak.currentDays}-day training streak`
              }
            >
              <span className={styles.streakGlyph} aria-hidden="true">
                🔥
              </span>
              {streak.currentDays}
            </span>
          )}
          <UnitToggle />
        </div>
      </header>

      <main className={styles.content}>
        <PageTransition>
          <Outlet />
        </PageTransition>
      </main>

      {!immersive && (
        <nav className={styles.bottomNav} aria-label="Primary">
          <div className={styles.navGroup}>
            {LEFT_ITEMS.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </div>

          <NavLink
            to="/record"
            className={({ isActive }) => `${styles.fab} ${isActive ? styles.fabActive : ''}`}
            aria-label="Record an attempt"
          >
            <RecordIcon />
          </NavLink>

          <div className={styles.navGroup}>
            {RIGHT_ITEMS.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </div>
        </nav>
      )}
    </div>
  )
}

function NavItem({
  to,
  label,
  icon: Icon,
}: {
  to: string
  label: string
  icon: () => React.ReactElement
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `${styles.navItem} ${isActive ? styles.navActive : ''}`}
    >
      <span className={styles.navIcon}>
        <Icon />
      </span>
      <span className={styles.navLabel}>{label}</span>
    </NavLink>
  )
}

function HomeIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 10.5 12 3l9 7.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ProgressIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 18V9M10 18V5M16 18v-6M22 18h-2" strokeLinecap="round" />
      <path d="M2 21h20" strokeLinecap="round" opacity="0.4" />
    </svg>
  )
}

function LeaderboardIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M7 21V13H3v8M14 21V3h-4v18M21 21v-6h-4v6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ProfileIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" strokeLinecap="round" />
    </svg>
  )
}

function RecordIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" opacity="0.5" />
      <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />
    </svg>
  )
}
