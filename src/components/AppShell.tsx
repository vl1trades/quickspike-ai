import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { UnitToggle } from './UnitToggle'
import styles from './AppShell.module.css'

const NAV_ITEMS = [
  { to: '/record', label: 'Record', icon: RecordIcon },
  { to: '/progress', label: 'Progress', icon: ProgressIcon },
  { to: '/leaderboard', label: 'Leaderboard', icon: LeaderboardIcon },
]

// Persistent chrome for every screen behind RequireProfile — must stay nested
// inside RequireAuth > RequireProfile in App.tsx so the nav never renders for
// a signed-out or profile-less user (see docs/plan.md redesign notes).
export function AppShell() {
  const { signOut } = useAuth()

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <span className={styles.wordmark}>QuickSpike</span>
        <div className={styles.topActions}>
          <UnitToggle />
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Sign out"
            onClick={() => signOut()}
          >
            <SignOutIcon />
          </button>
        </div>
      </header>

      <main className={styles.content}>
        <Outlet />
      </main>

      <nav className={styles.bottomNav} aria-label="Primary">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ''}`}
          >
            <Icon />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

function RecordIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </svg>
  )
}

function ProgressIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 19V10" strokeLinecap="round" />
      <path d="M12 19V5" strokeLinecap="round" />
      <path d="M20 19v-6" strokeLinecap="round" />
    </svg>
  )
}

function LeaderboardIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M8 21V11M16 21V4M12 21v-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SignOutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
