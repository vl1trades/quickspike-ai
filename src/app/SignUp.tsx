import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'

export function SignUp() {
  const { user, signUp } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)

  if (user) return <Navigate to="/onboarding" replace />

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    const { error, needsEmailConfirmation } = await signUp(email, password)
    setSubmitting(false)
    if (error) {
      setError(error)
      return
    }
    if (needsEmailConfirmation) {
      setCheckEmail(true)
      return
    }
    navigate('/onboarding')
  }

  if (checkEmail) {
    return (
      <div style={{ maxWidth: 360, margin: '48px auto', fontFamily: 'system-ui, sans-serif' }}>
        <h1>Check your email</h1>
        <p>We sent a confirmation link to {email}. Click it, then sign in.</p>
        <Link to="/signin">Back to sign in</Link>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 360, margin: '48px auto', fontFamily: 'system-ui, sans-serif' }}>
      <h1>Create your account</h1>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input
          type="password"
          placeholder="Password (min 6 characters)"
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <p style={{ color: 'crimson' }}>{error}</p>}
        <button type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Sign up'}
        </button>
      </form>
      <p>
        Already have an account? <Link to="/signin">Sign in</Link>
      </p>
    </div>
  )
}
