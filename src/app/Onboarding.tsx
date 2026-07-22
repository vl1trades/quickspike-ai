import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { createProfile, type AgeBracket, type Gender } from '../api/profiles'

// Collects the fields required by profiles.age_bracket (NOT NULL) and the
// ones the future leaderboard fairness segmentation depends on (PRD §7.3:
// segmented by attempt type, gender, and age bracket) — asked once, up
// front, rather than backfilled later when leaderboards ship.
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
      navigate('/record')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ maxWidth: 420, margin: '48px auto', fontFamily: 'system-ui, sans-serif' }}>
      <h1>Tell us about you</h1>
      <p style={{ color: '#555' }}>This keeps leaderboards fair — you're only ever ranked against players in the same bracket.</p>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input
          placeholder="Display name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
        />
        <label>
          Age bracket
          <select value={ageBracket} onChange={(e) => setAgeBracket(e.target.value as AgeBracket)}>
            <option value="youth">Youth</option>
            <option value="high_school">High school</option>
            <option value="adult">Adult</option>
          </select>
        </label>
        <label>
          Gender (optional, for fair leaderboard brackets)
          <select value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
            <option value="unspecified">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <input placeholder="School (optional)" value={school} onChange={(e) => setSchool(e.target.value)} />
        <input placeholder="Club (optional)" value={club} onChange={(e) => setClub(e.target.value)} />
        <input placeholder="City (optional)" value={city} onChange={(e) => setCity(e.target.value)} />
        {error && <p style={{ color: 'crimson' }}>{error}</p>}
        <button type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : 'Continue'}
        </button>
      </form>
    </div>
  )
}
