import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { getMyProfile, type Profile } from '../api/profiles'

// Attempts reference profiles, and profiles.age_bracket is NOT NULL (see
// supabase/migrations/0001_core_schema.sql) — a signed-in user without a
// profile row yet can't submit an attempt, so every protected screen past
// this guard can assume a profile exists.
export function RequireProfile() {
  const { user } = useAuth()
  const [profile, setProfile] = useState<Profile | null | 'loading'>('loading')

  useEffect(() => {
    if (!user) return
    getMyProfile(user.id).then(setProfile)
  }, [user])

  if (profile === 'loading') return <p>Loading…</p>
  if (profile === null) return <Navigate to="/onboarding" replace />

  return <Outlet />
}
