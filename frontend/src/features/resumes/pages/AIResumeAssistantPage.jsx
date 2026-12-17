import { useEffect, useState } from 'react'
import '../resumeStudio.css'

import PageHeader from '../../../components/ui/PageHeader.jsx'
import { getResumes } from '../../../services/resumes.js'
import { isDemoAIResponse } from '../../../services/aiMode.js'
import {
  acceptAllTailoringSuggestions,
  acceptTailoringSuggestion,
  analyzeJobDescription,
  generateTailoringSuggestions,
  rejectTailoringSuggestion,
} from '../services/resumePhase7.js'

function formatValue(value) {
  if (Array.isArray(value)) return value.join(', ')
  if (value && typeof value === 'object') return JSON.stringify(value)
  return value ?? 'Not provided'
}

function AIResumeAssistantPage() {
  const [resumes, setResumes] = useState([])
  const [resumeId, setResumeId] = useState('')
  const [title, setTitle] = useState('')
  const [company, setCompany] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [suggestions, setSuggestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    getResumes()
      .then((savedResumes) => {
        if (!active) return
        setResumes(savedResumes)
        if (savedResumes[0]) setResumeId(String(savedResumes[0].id))
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function runAnalysis(event) {
    event.preventDefault()
    if (!resumeId || jobDescription.trim().length < 30) {
      setError('Select a resume and enter at least 30 characters for the job description.')
      return
    }
    setBusy('analysis')
    setError('')
    setNotice('')
    try {
      const result = await analyzeJobDescription({
        resume_id: Number(resumeId),
        title: title.trim(),
        company: company.trim(),
        job_description: jobDescription,
      })
      setAnalysis(result)
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function runTailoring() {
    if (!analysis) return
    setBusy('tailoring')
    setError('')
    setNotice('')
    try {
      const result = await generateTailoringSuggestions(
        Number(resumeId),
        analysis.id,
      )
      setSuggestions(result)
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function decideSuggestion(suggestion, action) {
    if (isDemoAIResponse(suggestions)) return
    setBusy(`suggestion-${suggestion.id}`)
    setError('')
    setNotice('')
    try {
      const result = action === 'accept'
        ? await acceptTailoringSuggestion(suggestion.id)
        : await rejectTailoringSuggestion(suggestion.id)
      setSuggestions((current) =>
        current.map((item) => item.id === result.id ? result : item),
      )
      setNotice(`Suggestion ${action === 'accept' ? 'accepted' : 'rejected'}.`)
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function acceptAll() {
    if (!analysis || isDemoAIResponse(suggestions)) return
    setBusy('accept-all')
    setError('')
    setNotice('')
    try {
      const result = await acceptAllTailoringSuggestions(
        Number(resumeId),
        analysis.id,
      )
      setSuggestions(result)
      setNotice('Approved tailoring suggestions were applied.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message)
    } finally {
      setBusy('')
    }
  }

  const match = analysis?.match_result
  const demoAnalysis = isDemoAIResponse(analysis)
  const demoSuggestions = isDemoAIResponse(suggestions)

  return (
    <div className="ai-assistant-page">
      <PageHeader
        eyebrow="AI Resume Assistant"
        title="Job & ATS Analysis"
        description="Analyze a real job description and review every proposed resume change before it is saved."
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      {loading ? (
        <div className="workspace-panel resume-loading" role="status">
          Loading resume analysis tools…
        </div>
      ) : (
        <div className="row g-4">
          <div className="col-12 col-xl-5">
            <form className="workspace-panel ai-assistant-panel" onSubmit={runAnalysis}>
              <h2>Job description</h2>
              <label className="form-label" htmlFor="ai-resume-select">Saved resume</label>
              <select
                className="form-select"
                id="ai-resume-select"
                onChange={(event) => setResumeId(event.target.value)}
                value={resumeId}
              >
                {resumes.map((resume) => (
                  <option key={resume.id} value={resume.id}>{resume.title}</option>
                ))}
              </select>
              <label className="form-label mt-3" htmlFor="ai-job-title">Target job title</label>
              <input
                className="form-control"
                id="ai-job-title"
                maxLength={240}
                onChange={(event) => setTitle(event.target.value)}
                value={title}
              />
              <label className="form-label mt-3" htmlFor="ai-company">Company</label>
              <input
                className="form-control"
                id="ai-company"
                maxLength={240}
                onChange={(event) => setCompany(event.target.value)}
                value={company}
              />
              <label className="form-label mt-3" htmlFor="ai-job-description">Job description</label>
              <textarea
                className="form-control"
                id="ai-job-description"
                maxLength={50000}
                onChange={(event) => setJobDescription(event.target.value)}
                rows={12}
                value={jobDescription}
              />
              <small className="text-muted">{jobDescription.length}/50000 characters</small>
              <button
                className="btn btn-primary mt-3"
                disabled={busy === 'analysis' || !resumeId}
                type="submit"
              >
                {busy === 'analysis' ? 'Analyzing…' : 'Analyze job description'}
              </button>
            </form>
          </div>

          <div className="col-12 col-xl-7">
            {!analysis ? (
              <div className="workspace-panel ai-assistant-empty">
                Paste a job description to see extracted requirements and match information.
              </div>
            ) : (
              <>
                {demoAnalysis && (
                  <div className="alert alert-warning" role="note">
                    <strong>Demo sample.</strong> This fictional ATS result was not calculated
                    from your resume or the job description you entered.
                  </div>
                )}
                <section className="workspace-panel ai-assistant-panel">
                  <div className="d-flex justify-content-between align-items-start gap-3">
                    <div>
                      <p className="page-header__eyebrow">Resume match</p>
                      <h2>{match?.overall_score ?? 'Unavailable'}{match?.overall_score == null ? '' : '/100'}</h2>
                    </div>
                    {busy !== 'tailoring' && (
                      <button className="btn btn-outline-primary" onClick={runTailoring} type="button">
                        Generate reviewable suggestions
                      </button>
                    )}
                  </div>
                  <p className="text-muted small">{match?.methodology?.description}</p>

                  <div className="ai-match-categories">
                    {Object.entries(match?.category_scores ?? {}).map(([category, score]) => (
                      <div key={category}>
                        <span>{category}</span>
                        <strong>{score}/100</strong>
                      </div>
                    ))}
                  </div>

                  <div className="ai-match-lists">
                    <div>
                      <h3>Matching skills</h3>
                      <p>{match?.matched_skills?.length ? match.matched_skills.join(', ') : 'None identified'}</p>
                    </div>
                    <div>
                      <h3>Missing skills</h3>
                      <p>{match?.missing_skills?.length ? match.missing_skills.join(', ') : 'None identified'}</p>
                    </div>
                  </div>
                </section>

                <section className="workspace-panel ai-assistant-panel mt-4">
                  <h2>Extracted requirements</h2>
                  <div className="ai-extraction-grid">
                    <div><h3>Required skills</h3><p>{analysis.extracted.required_skills?.join(', ') || 'None identified'}</p></div>
                    <div><h3>Preferred skills</h3><p>{analysis.extracted.preferred_skills?.join(', ') || 'None identified'}</p></div>
                    <div><h3>Technical tools</h3><p>{analysis.extracted.technical_tools?.join(', ') || 'None identified'}</p></div>
                    <div><h3>Responsibilities</h3><p>{analysis.extracted.responsibilities?.join(' ') || 'None identified'}</p></div>
                  </div>
                </section>

                {suggestions.length > 0 && (
                  <section className="workspace-panel ai-assistant-panel mt-4">
                    <div className="d-flex justify-content-between align-items-center gap-3">
                      <h2>Before and after review</h2>
                      {demoSuggestions ? (
                        <span className="badge text-bg-warning">Sample only · read-only</span>
                      ) : suggestions.some((item) => item.status === 'pending') && (
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={busy === 'accept-all'}
                          onClick={acceptAll}
                          type="button"
                        >
                          Accept all shown changes
                        </button>
                      )}
                    </div>
                    {suggestions.map((suggestion) => (
                      <article className="ai-suggestion-comparison" key={suggestion.id}>
                        <div>
                          <h3>{suggestion.section.replaceAll('_', ' ')}</h3>
                          <p><strong>Original</strong></p>
                          <p>{formatValue(suggestion.original_value)}</p>
                        </div>
                        <div>
                          <p><strong>Proposed</strong></p>
                          <p>{formatValue(suggestion.proposed_value)}</p>
                          <small>{suggestion.rationale}</small>
                        </div>
                        {demoSuggestions ? (
                          <p className="small text-warning-emphasis mb-0">
                            Sample suggestion cannot be accepted, saved or added to resume history.
                          </p>
                        ) : suggestion.status === 'pending' ? (
                          <div className="d-flex gap-2">
                            <button
                              className="btn btn-primary btn-sm"
                              disabled={Boolean(busy)}
                              onClick={() => decideSuggestion(suggestion, 'accept')}
                              type="button"
                            >
                              Accept
                            </button>
                            <button
                              className="btn btn-outline-secondary btn-sm"
                              disabled={Boolean(busy)}
                              onClick={() => decideSuggestion(suggestion, 'reject')}
                              type="button"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="badge text-bg-light">{suggestion.status}</span>
                        )}
                      </article>
                    ))}
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default AIResumeAssistantPage
