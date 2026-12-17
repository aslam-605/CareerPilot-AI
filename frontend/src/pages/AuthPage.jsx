import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../context/useAuth.js'

function firstErrorMessage(value) {
  if (typeof value === 'string') {
    return value
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const message = firstErrorMessage(entry)
      if (message) {
        return message
      }
    }
    return null
  }

  if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) {
      const message = firstErrorMessage(entry)
      if (message) {
        return message
      }
    }
  }

  return null
}

function getErrorMessage(error) {
  const payload = error?.response?.data
  const details = firstErrorMessage(payload?.error?.details)
  if (details) {
    return details
  }
  if (typeof payload?.message === 'string') {
    return payload.message
  }
  if (error?.isAxiosError && !error.response) {
    return 'Unable to reach CareerPilot AI. Check that the backend is running and try again.'
  }
  if (typeof error?.message === 'string') {
    return error.message
  }
  return 'We could not complete your request. Please try again.'
}

function AuthPage({ mode }) {
  const isRegister = mode === 'register'
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, isLoading, login, register } = useAuth()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  if (isLoading) {
    return (
      <main className="auth-loading" role="status" aria-live="polite">
        <span className="spinner-border spinner-border-sm" aria-hidden="true" />
        <span>Checking your session…</span>
      </main>
    )
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrorMessage('')
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    const credentials = {
      email: String(formData.get('email') ?? '').trim(),
      password: String(formData.get('password') ?? ''),
    }

    try {
      if (isRegister) {
        await register(credentials)
      } else {
        await login(credentials)
      }

      const requestedPath = location.state?.from?.pathname
      const destination =
        requestedPath?.startsWith('/') &&
        requestedPath !== '/login' &&
        requestedPath !== '/register'
          ? requestedPath
          : '/dashboard'
      navigate(destination, { replace: true })
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-page__story" aria-label="CareerPilot AI">
        <Link className="brand-lockup auth-brand" to="/">
          <span className="brand-mark" aria-hidden="true">CP</span>
          <span className="brand-name">
            CareerPilot AI
            <small>Your next move, with focus</small>
          </span>
        </Link>
        <div className="auth-story-copy">
          <span className="auth-story-copy__icon" aria-hidden="true">
            <i className="bi bi-compass" />
          </span>
          <p className="auth-story-copy__eyebrow">A workspace for your next chapter</p>
          <h1>Move forward with a clearer career plan.</h1>
          <p>
            Keep your career tools and next steps together as CareerPilot AI
            grows with you.
          </p>
        </div>
        <p className="auth-page__footnote">
          <i className="bi bi-shield-check" aria-hidden="true" />
          Your account is managed securely by CareerPilot AI.
        </p>
      </section>

      <section className="auth-page__panel">
        <div className="auth-card">
          <Link className="auth-card__mobile-brand" to="/">
            <span className="brand-mark" aria-hidden="true">CP</span>
            <strong>CareerPilot AI</strong>
          </Link>
          <p className="auth-card__eyebrow">
            {isRegister ? 'Get started' : 'Welcome back'}
          </p>
          <h2>{isRegister ? 'Create your account' : 'Sign in to your account'}</h2>
          <p className="auth-card__description">
            {isRegister
              ? 'Use your email and a strong password to get started.'
              : 'Enter your email and password to continue to your workspace.'}
          </p>

          {location.state?.notice && (
            <div className="alert alert-info auth-message" role="status">
              {location.state.notice}
            </div>
          )}
          {errorMessage && (
            <div className="alert alert-danger auth-message" role="alert">
              {errorMessage}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            <div>
              <label className="form-label" htmlFor="auth-email">Email address</label>
              <input
                autoComplete="email"
                autoFocus
                className="form-control auth-input"
                id="auth-email"
                name="email"
                placeholder="you@example.com"
                required
                type="email"
              />
            </div>
            <div>
              <label className="form-label" htmlFor="auth-password">Password</label>
              <input
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                className="form-control auth-input"
                id="auth-password"
                minLength={isRegister ? 8 : undefined}
                name="password"
                placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
                required
                type="password"
              />
              {isRegister && (
                <small className="auth-form__hint">
                  Choose a strong password that does not use common words.
                </small>
              )}
            </div>
            <button
              className="btn btn-primary auth-submit"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? (
                <>
                  <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                  {isRegister ? 'Creating account…' : 'Signing in…'}
                </>
              ) : (
                <>
                  {isRegister ? 'Create account' : 'Sign in'}
                  <i
                    className={`bi ${isRegister ? 'bi-arrow-right' : 'bi-box-arrow-in-right'}`}
                    aria-hidden="true"
                  />
                </>
              )}
            </button>
          </form>

          <p className="auth-card__switch">
            {isRegister ? 'Already have an account?' : 'New to CareerPilot AI?'}{' '}
            <Link to={isRegister ? '/login' : '/register'}>
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
          <Link className="auth-card__home" to="/">
            <i className="bi bi-arrow-left" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </section>
    </main>
  )
}

export default AuthPage
