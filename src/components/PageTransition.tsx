import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import styles from './PageTransition.module.css'

// Cross-fades between routes. Deliberately a fade-and-rise rather than a
// horizontal slide: the bottom nav is a flat set of peers with no left/right
// ordering, so sliding would imply a spatial relationship that isn't there.
//
// Implemented by keying a wrapper on the pathname — React tears down the old
// subtree and mounts a new one, and the CSS animation runs on mount. That
// means no exit animation (the old screen is gone the instant the route
// changes), which is the right trade here: an exit animation would delay every
// navigation by its own duration, and this app's whole pitch is feeling fast.
export function PageTransition({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()

  // Scroll position is per-route: returning to a list should start at the top
  // rather than wherever the previous screen happened to be scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname])

  return (
    <div key={pathname} className={styles.page}>
      {children}
    </div>
  )
}

// Staggers list children in on mount — each starts its rise a little after the
// one above it, which reads as the list assembling rather than blinking into
// place. The delay is capped so a long list doesn't end with items animating
// in seconds after the user has already started reading.
//
// Deliberately a plain function, not a `use`-prefixed hook: it's called inside
// .map(), where anything named like a hook would read as a conditional hook
// call to both the linter and the next person editing this.
export function staggerStyle(index: number, stepMs = 55, capMs = 320): React.CSSProperties {
  return { animationDelay: `${Math.min(index * stepMs, capMs)}ms` }
}
