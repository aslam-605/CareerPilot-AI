import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { getOnboardingProgress } from '../services/onboarding.js'

function OnboardingProgressCard() {
  const [progress, setProgress] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadProgress() {
    setIsLoading(true)
    setError('')
    try {
      setProgress(await getOnboardingProgress())
    } catch (requestError) {
      const message = requestError?.response?.data?.message
      setError(
        typeof message === 'string'
          ? message
          : 'We could not load your profile progress. Please try again.',
      )
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    getOnboardingProgress()
      .then((result) => {
        if (active) {
          setProgress(result)
        }
      })
      .catch((requestError) => {
        if (active) {
          const message = requestError?.response?.data?.message
          setError(
            typeof message === 'string'
              ? message
              : 'We could not load your profile progress. Please try again.',
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  if (isLoading) {
    return (
      <section className="workspace-panel onboarding-progress-card" aria-label="Profile completion">
        <div className="onboarding-card-loading" role="status">
          <span className="spinner-border spinner-border-sm" aria-hidden="true" />
          Loading your profile completion…
        </div>
      </section>
    )
  }

  if (error || !progress) {
    return (
      <section className="workspace-panel onboarding-progress-card" aria-label="Profile completion">
        <div className="onboarding-card-heading">
          <div>
            <p className="page-header__eyebrow">Your profile</p>
            <h2>Profile completion</h2>
          </div>
          <Link className="btn btn-primary" to="/onboarding">
            Continue onboarding
          </Link>
        </div>
        <div className="alert alert-warning mb-3" role="alert">
          {error || 'Progress is not available right now.'}
        </div>
        <button className="btn btn-outline-secondary btn-sm" onClick={loadProgress} type="button">
          Try again
        </button>
      </section>
    )
  }

  const isComplete = progress.onboarding_completed

  return (
    <section className="workspace-panel onboarding-progress-card" aria-label="Profile completion">
      <div className="onboarding-card-heading">
        <div>
          <p className="page-header__eyebrow">Your profile</p>
          <h2>{isComplete ? 'Your profile is complete' : 'Make your profile your own'}</h2>
          <p>
            {isComplete
              ? 'You can revisit and update your information whenever it changes.'
              : 'Add verified information at your pace. Your progress is saved as you go.'}
          </p>
        </div>
        <Link className="btn btn-primary" to="/onboarding">
          {isComplete ? 'Edit your profile' : 'Continue onboarding'}
          <i className={`bi ${isComplete ? 'bi-pencil-square' : 'bi-arrow-right'} ms-2`} aria-hidden="true" />
        </Link>
      </div>

      <div className="onboarding-card-progress">
        <div className="onboarding-card-progress__labels">
          <span>Profile completion</span>
          <strong>{progress.completion_percentage}%</strong>
        </div>
        <div
          aria-label={`Profile ${progress.completion_percentage}% complete`}
          aria-valuemax="100"
          aria-valuemin="0"
          aria-valuenow={progress.completion_percentage}
          className="progress onboarding-progress-bar"
          role="progressbar"
        >
          <div
            className="progress-bar"
            style={{ width: `${progress.completion_percentage}%` }}
          />
        </div>
      </div>

      <div className="onboarding-card-sections">
        <div>
          <h3>
            <i className="bi bi-check-circle-fill me-2" aria-hidden="true" />
            Completed sections
          </h3>
          {progress.completed_sections.length ? (
            <ul>
              {progress.completed_sections.map((section) => (
                <li key={section}>{section}</li>
              ))}
            </ul>
          ) : (
            <p className="onboarding-card-empty">No sections completed yet.</p>
          )}
        </div>
        <div>
          <h3>
            <i className="bi bi-circle me-2" aria-hidden="true" />
            Still to complete
          </h3>
          {progress.missing_sections.length ? (
            <ul>
              {progress.missing_sections.map((section) => (
                <li key={section}>{section}</li>
              ))}
            </ul>
          ) : (
            <p className="onboarding-card-empty">All profile sections are complete.</p>
          )}
        </div>
      </div>
    </section>
  )
}

export default OnboardingProgressCard
