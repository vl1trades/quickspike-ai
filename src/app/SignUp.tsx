import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { BrandMark } from '../components/BrandMark'
import styles from './Auth.module.css'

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
      <div className={styles.page}>
        <BrandMark />
        <h1 className={styles.title}>Check your email</h1>
        <p className={styles.notice}>
          We sent a confirmation link to <strong>{email}</strong>. Click it, then sign in.
        </p>
        <p className={styles.footer}>
          <Link to="/signin">Back to sign in</Link>
        </p>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <BrandMark />

      <h1 className={styles.title}>Put a number on it</h1>
      <p className={styles.subtitle}>
        Record a serve or spike with any phone camera and get an estimated speed in under a minute.
        No radar gun, no wearables.
      </p>

      <form onSubmit={handleSubmit} className={styles.form}>
        <input
          className={styles.input}
          type="email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className={styles.input}
          type="password"
          autoComplete="new-password"
          placeholder="Password (min 6 characters)"
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <p className={styles.error}>{error}</p>}
        <button className={styles.submit} type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className={styles.footer}>
        Already have an account? <Link to="/signin">Sign in</Link>
      </p>

      {/* The PRD's primary persona is 16 (§4), so the minors/consent posture in
          docs/plan.md's security section applies from signup onward, not as a
          V2 concern. */}
      <p className={styles.legal}>
        Clips stay private to your account unless you choose to share them. Speeds are
        training-grade estimates, not certified measurements.
      </p>
    </div>
  )
}
