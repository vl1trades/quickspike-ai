import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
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
        <h1 className={styles.title}>Check your email</h1>
        <p className={styles.body}>We sent a confirmation link to {email}. Click it, then sign in.</p>
        <p className={styles.footer}>
          <Link to="/signin">Back to sign in</Link>
        </p>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Create your account</h1>
      <p className={styles.subtitle}>Start tracking your speed.</p>
      <form onSubmit={handleSubmit} className={styles.form}>
        <input
          className={styles.input}
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className={styles.input}
          type="password"
          placeholder="Password (min 6 characters)"
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <p className={styles.error}>{error}</p>}
        <button className={styles.submit} type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Sign up'}
        </button>
      </form>
      <p className={styles.footer}>
        Already have an account? <Link to="/signin">Sign in</Link>
      </p>
    </div>
  )
}
