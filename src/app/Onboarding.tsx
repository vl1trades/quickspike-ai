import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { createProfile } from '../api/profiles'
import type { AgeBracket, Gender } from '../lib/profileTypes'
import { BrandMark } from '../components/BrandMark'
import styles from './Auth.module.css'

// Collects the fields required by profiles.age_bracket (NOT NULL) and the
// ones leaderboard fairness segmentation depends on (PRD §7.3: segmented by
// attempt type, gender, and age bracket) — asked once, up front, rather than
// backfilled later.
//
// School/club/city are optional here and editable later from Profile; each one
// filled in unlocks the matching leaderboard scope.
export function Onboarding() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState('')
  const [ageBracket, setAgeBracket] = useState<AgeBracket>('adult')
  const [gender, setGender] = useState<Gender>('unspecified')
  const [school, setSchool] = useState('')
  const [club, setClub] = useState('')
  const [city, setCity] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!user) return null // RequireAuth guards this route; guard here is just for TypeScript.

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await createProfile(user.id, { displayName, ageBracket, gender, school, club, city })
      navigate('/home')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.page}>
      <BrandMark />

      <h1 className={styles.title}>Tell us about you</h1>
      <p className={styles.subtitle}>
        This keeps leaderboards fair — you're only ever ranked against players in the same bracket.
      </p>

      <form onSubmit={handleSubmit} className={styles.form}>
        <input
          className={styles.input}
          placeholder="Display name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
        />

        <label className={styles.label}>
          Age bracket
          <select
            className={styles.select}
            value={ageBracket}
            onChange={(e) => setAgeBracket(e.target.value as AgeBracket)}
          >
            <option value="youth">Youth</option>
            <option value="high_school">High school</option>
            <option value="adult">Adult</option>
          </select>
        </label>

        <label className={styles.label}>
          Gender (for fair brackets)
          <select
            className={styles.select}
            value={gender}
            onChange={(e) => setGender(e.target.value as Gender)}
          >
            <option value="unspecified">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>

        <input
          className={styles.input}
          placeholder="School (optional)"
          value={school}
          onChange={(e) => setSchool(e.target.value)}
        />
        <input
          className={styles.input}
          placeholder="Club (optional)"
          value={club}
          onChange={(e) => setClub(e.target.value)}
        />
        <input
          className={styles.input}
          placeholder="City (optional)"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />

        {error && <p className={styles.error}>{error}</p>}

        <button className={styles.submit} type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : 'Continue'}
        </button>
      </form>

      <p className={styles.legal}>
        Each of school, club and city you fill in unlocks that leaderboard. You can change any of
        this later from your profile.
      </p>
    </div>
  )
}
