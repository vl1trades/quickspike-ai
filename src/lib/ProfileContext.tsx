import { createContext, useContext, type ReactNode } from 'react'
import type { Profile } from '../api/profiles'

// The signed-in user's profile row, provided by RequireProfile (which already
// has to load it to decide whether to redirect to onboarding). Every screen
// behind that guard can therefore read the profile without its own fetch —
// leaderboard bracket defaults, the pro-comparison benchmark, and the profile
// editor all need it.

interface ProfileContextValue {
  profile: Profile
  /** Replaces the cached row after an edit, so the UI updates without a reload. */
  setProfile: (profile: Profile) => void
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

export function ProfileProvider({
  profile,
  setProfile,
  children,
}: {
  profile: Profile
  setProfile: (profile: Profile) => void
  children: ReactNode
}) {
  return (
    <ProfileContext.Provider value={{ profile, setProfile }}>{children}</ProfileContext.Provider>
  )
}

// Safe to assume non-null: this only resolves behind RequireProfile, which
// redirects to onboarding when there's no profile row.
export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext)
  if (!ctx) throw new Error('useProfile must be used within a ProfileProvider')
  return ctx
}
