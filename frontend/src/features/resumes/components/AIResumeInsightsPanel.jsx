import { useEffect, useState } from 'react'

import {
  getAIProviderHealth,
  getResumeAssistantErrorMessage,
  requestResumeAI,
} from '../services/aiResumeAssistant.js'
import { isDemoAIResponse } from '../../../services/aiMode.js'

function AIResumeInsightsPanel({ resumeId, disabled, onApplyFinding }) {
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [skills, setSkills] = useState(null)
  const [review, setReview] = useState(null)
  const [edits, setEdits] = useState({})
  const [decisions, setDecisions] = useState({})
  const [providerHealth, setProviderHealth] = useState(null)
  const [healthError, setHealthError] = useState('')

  useEffect(() => {
    let active = true
    getAIProviderHealth()
      .then((health) => {
        if (active) {
          setProviderHealth(health)
          setHealthError('')
        }
      })
      .catch((requestError) => {
        if (active) setHealthError(getResumeAssistantErrorMessage(requestError))
      })
    return () => {
      active = false
    }
  }, [])

  async function run(action) {
    if (busyAction || disabled) return
    setBusyAction(action)
    setError('')
    try {
      const result = await requestResumeAI(resumeId, action)
      if (action === 'suggest-skills') setSkills(result)
      if (action === 'review-resume') {
        setReview(result)
        setEdits({})
        setDecisions({})
      }
    } catch (requestError) {
      setError(getResumeAssistantErrorMessage(requestError))
    } finally {
      setBusyAction('')
    }
  }

  async function acceptFinding(index, finding) {
    if (busyAction || decisions[index]) return
    setBusyAction(`finding-${index}`)
    setError('')
    try {
      await onApplyFinding(finding, edits[index] ?? finding.suggestion)
      setDecisions((current) => ({ ...current, [index]: 'accepted' }))
    } catch (requestError) {
      setError(
        requestError?.code === 'USER_VISIBLE'
          ? requestError.message
          : getResumeAssistantErrorMessage(requestError),
      )
    } finally {
      setBusyAction('')
    }
  }

  function rejectFinding(index) {
    setDecisions((current) => ({ ...current, [index]: 'rejected' }))
  }

  return (
    <section className="resume-editor-panel" aria-labelledby="ai-review-title">
      <div className="resume-editor-panel__heading">
        <div>
          <h3 id="ai-review-title">AI resume review</h3>
          <p>Request suggestions only when you choose. AI never changes this resume automatically.</p>
        </div>
      </div>

      {disabled && (
        <p className="alert alert-warning py-2">
          Save or discard current edits before requesting a review of saved resume data.
        </p>
      )}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <p className="small" aria-live="polite">
        Provider status:{' '}
        {providerHealth
          ? providerHealth.mode === 'demo'
            ? 'Demo mode · Static sample responses only'
            : `${providerHealth.status.replaceAll('_', ' ')} (${providerHealth.provider})${providerHealth.local_only ? ' · Local-only mode' : ''}`
          : healthError || 'checking…'}
      </p>
      {providerHealth?.last_successful_connection && (
        <p className="small text-muted">
          Last successful connection: {new Date(providerHealth.last_successful_connection).toLocaleString()}
        </p>
      )}
      <div className="d-flex flex-wrap gap-2">
        <button
          className="btn btn-outline-primary"
          disabled={disabled || Boolean(busyAction)}
          onClick={() => run('suggest-skills')}
          type="button"
        >
          {busyAction === 'suggest-skills' ? 'Reviewing skills…' : 'Suggest technical skills'}
        </button>
        <button
          className="btn btn-outline-primary"
          disabled={disabled || Boolean(busyAction)}
          onClick={() => run('review-resume')}
          type="button"
        >
          {busyAction === 'review-resume' ? 'Reviewing resume…' : 'Review saved resume'}
        </button>
      </div>

      {busyAction && <span className="visually-hidden" role="status">AI request in progress</span>}

      {skills && (
        <div className="mt-4">
          {isDemoAIResponse(skills) && (
            <div className="alert alert-warning py-2" role="note">
              Demo sample only. These fictional skills are not based on or added to your resume.
            </div>
          )}
          <h4 className="h5">Technical skills</h4>
          <p>
            Existing skills: {skills.existing_skills.length
              ? skills.existing_skills.join(', ')
              : 'No skills are recorded on this resume.'}
          </p>
          {skills.suggestions.length === 0 ? (
            <p className="text-muted">No additional evidence-supported skills were suggested.</p>
          ) : (
            <ul className="list-group">
              {skills.suggestions.map((item) => (
                <li className="list-group-item" key={`${item.skill_name}-${item.category}`}>
                  <strong>{item.skill_name}</strong> <span className="text-muted">({item.category})</span>
                  <p className="mb-1">{item.reason}</p>
                  <small className="text-muted">Resume evidence: {item.supporting_context}</small>
                  <p className="small text-warning-emphasis mb-0">
                    Suggested only; not verified and not added to your resume.
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {review && (
        <div className="mt-4">
          {isDemoAIResponse(review) && (
            <div className="alert alert-warning py-2" role="note">
              Demo sample only. The fictional findings are not based on or applied to your resume.
            </div>
          )}
          <h4 className="h5">Review findings</h4>
          {review.findings.length === 0 ? (
            <p className="text-muted">No improvement findings were returned.</p>
          ) : (
            <div className="d-grid gap-3">
              {review.findings.map((finding, index) => {
                const canApply = !isDemoAIResponse(review) && (
                  (finding.section === 'professional_summary' &&
                    finding.field_name === 'professional_summary' &&
                    finding.record_id === null) ||
                  (finding.section === 'experience' &&
                    ['responsibilities', 'achievements'].includes(finding.field_name) &&
                    Number.isInteger(finding.record_id)) ||
                  (finding.section === 'projects' &&
                    finding.field_name === 'description' &&
                    Number.isInteger(finding.record_id)))
                return (
                  <article className="border rounded p-3" key={`${finding.section}-${finding.record_id}-${index}`}>
                    <div className="d-flex justify-content-between gap-2">
                      <h5 className="h6">{finding.section.replaceAll('_', ' ')}</h5>
                      <span className={`badge text-bg-${finding.priority === 'high' ? 'danger' : finding.priority === 'medium' ? 'warning' : 'secondary'}`}>
                        {finding.priority}
                      </span>
                    </div>
                    <p>{finding.issue}</p>
                    {finding.original_text && (
                      <p><strong>Original:</strong> {finding.original_text}</p>
                    )}
                    <p><strong>Suggestion:</strong> {finding.suggestion}</p>
                    <p className="small text-muted">{finding.rationale}</p>
                    {finding.needs_more_information?.length > 0 && (
                      <p className="alert alert-warning py-2">
                        More information needed: {finding.needs_more_information.join(' ')}
                      </p>
                    )}
                    {canApply && !decisions[index] && (
                      <>
                        <label className="form-label small" htmlFor={`ai-review-edit-${index}`}>
                          Edit suggestion before saving
                        </label>
                        <textarea
                          className="form-control mb-2"
                          disabled={Boolean(busyAction)}
                          id={`ai-review-edit-${index}`}
                          onChange={(event) =>
                            setEdits((current) => ({ ...current, [index]: event.target.value }))
                          }
                          rows={3}
                          value={edits[index] ?? finding.suggestion}
                        />
                      </>
                    )}
                    {decisions[index] ? (
                      <p className="mb-0" role="status">
                        Suggestion {decisions[index]}.
                      </p>
                    ) : canApply ? (
                      <div className="d-flex flex-wrap gap-2">
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={Boolean(busyAction) || !(edits[index] ?? finding.suggestion).trim()}
                          onClick={() => acceptFinding(index, finding)}
                          type="button"
                        >
                          {busyAction === `finding-${index}` ? 'Saving…' : 'Accept & save'}
                        </button>
                        <button
                          className="btn btn-outline-secondary btn-sm"
                          disabled={Boolean(busyAction)}
                          onClick={() => rejectFinding(index)}
                          type="button"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <p className="small text-muted mb-0">
                        {isDemoAIResponse(review)
                          ? 'Sample findings cannot be applied to your resume.'
                          : 'Review this finding and update the corresponding section manually.'}
                      </p>
                    )}
                  </article>
                )
              })}
            </div>
          )}
          {review.needs_more_information?.length > 0 && (
            <div className="alert alert-info mt-3">
              <strong>Questions:</strong> {review.needs_more_information.join(' ')}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default AIResumeInsightsPanel
