import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { getMyProfile, type Profile } from '../api/profiles'
import { ProfileProvider } from '../lib/ProfileContext'
import { Skeleton } from './Primitives'

// Attempts reference profiles, and profiles.age_bracket is NOT NULL (see
// supabase/migrations/0001_core_schema.sql) — a signed-in user without a
// profile row yet can't submit an attempt, so every protected screen past
// this guard can assume a profile exists.
//
// The loaded row is handed down through ProfileProvider rather than discarded,
// so the screens behind this guard don't each refetch it.
export function RequireProfile() {
  const { user } = useAuth()
  const [profile, setProfile] = useState<Profile | null | 'loading'>('loading')

  useEffect(() => {
    if (!user) return
    getMyProfile(user.id).then(setProfile)
  }, [user])

  if (profile === 'loading') {
    // Skeletons roughly the shape of the shell that's about to appear, so the
    // first paint after auth isn't a bare "Loading…" line.
    return (
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Skeleton height={44} radius={14} />
        <Skeleton height={150} radius={20} />
        <Skeleton height={90} radius={20} />
      </div>
    )
  }
  if (profile === null) return <Navigate to="/onboarding" replace />

  return (
    <ProfileProvider profile={profile} setProfile={setProfile}>
      <Outlet />
    </ProfileProvider>
  )
}
