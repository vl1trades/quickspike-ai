import styles from '../app/Auth.module.css'

// Logo lockup for the pre-app screens (sign in, sign up, onboarding). Shared
// so the three don't drift apart — inside the app the wordmark lives in the
// AppShell top bar instead.
export function BrandMark() {
  return (
    <div className={styles.brand}>
      <span className={styles.mark} aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.5 9.5c4 1.5 12 1.5 17 0M6 19c1.5-4.5 4-8 9.5-10.5M12 3c2.5 4 3.5 9 2.5 17.5" strokeLinecap="round" />
        </svg>
      </span>
      <span className={styles.wordmark}>
        Quick<span className={styles.wordmarkAccent}>Spike</span>
      </span>
    </div>
  )
}
