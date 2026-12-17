import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import '../jobs.css'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import { getResumes } from '../../../services/resumes.js'
import { createApplicationFromJob } from '../../applications/applicationsService.js'
import {
  getJob,
  matchJob,
  saveJob,
  unsaveJob,
} from '../jobsService.js'

function formatDate(value) {
  if (!value) return 'Unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleDateString()
}

function JobDetailPage() {
  const { jobId } = useParams()
  const [job, setJob] = useState(null)
  const [resumes, setResumes] = useState([])
  const [resumeId, setResumeId] = useState('')
  const [match, setMatch] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([getJob(jobId), getResumes()])
      .then(([loadedJob, savedResumes]) => {
        if (!active) return
        setJob(loadedJob)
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
  }, [jobId])

  async function handleSave() {
    setBusy('save')
    setError('')
    try {
      await saveJob(jobId, resumeId)
      setNotice('Job saved.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleUnsave() {
    setBusy('unsave')
    setError('')
    try {
      await unsaveJob(jobId)
      setNotice('Job removed from saved jobs.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleMatch() {
    setBusy('match')
    setError('')
    try {
      setMatch(await matchJob(jobId, resumeId))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleCreateApplication() {
    setBusy('application')
    setError('')
    try {
      await createApplicationFromJob(jobId, resumeId)
      setNotice('Application draft created. Open Application Tracker to update it.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  if (loading) {
    return <div className="workspace-panel resume-loading" role="status">Loading job details…</div>
  }

  if (!job) {
    return (
      <section className="workspace-panel">
        <h2>Job unavailable</h2>
        <p>{error || 'This listing could not be found.'}</p>
        <Link className="btn btn-primary" to="/jobs">Back to jobs</Link>
      </section>
    )
  }

  const result = match?.result

  return (
    <div className="jobs-page">
      <PageHeader
        eyebrow={`From ${job.source}`}
        title={job.title}
        description={`${job.company || 'Company unavailable'} · ${job.location || 'Location unavailable'}`}
        action={
          <Link className="btn btn-outline-secondary" to="/jobs">
            Back to jobs
          </Link>
        }
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      <div className="job-detail-layout">
        <section className="job-detail-panel">
          <div className="job-detail__top">
            <div>
              <span className="job-source-badge">{job.source}</span>
              <h2>{job.title}</h2>
              <p className="job-detail__company">{job.company || 'Company unavailable'}</p>
            </div>
            <span className="job-arrangement-badge">{job.work_arrangement}</span>
          </div>
          <div className="job-detail__meta">
            <span><i className="bi bi-geo-alt me-1" />{job.location || 'Location unavailable'}</span>
            <span>{job.employment_type.replaceAll('_', ' ')}</span>
            {job.experience_requirement && <span>{job.experience_requirement}</span>}
            {job.salary && <span>{job.salary}</span>}
            <span>Posted: {formatDate(job.publication_date)}</span>
            <span>Deadline: {formatDate(job.application_deadline)}</span>
          </div>
          <div className="job-detail-description">
            {job.description || 'No description was supplied by the source.'}
          </div>
          {job.responsibilities && (
            <div className="job-detail-description">
              <strong>Responsibilities</strong>
              <br />
              {job.responsibilities}
            </div>
          )}
          {job.required_qualifications && (
            <div className="job-detail-description">
              <strong>Required qualifications</strong>
              <br />
              {job.required_qualifications}
            </div>
          )}
          {job.preferred_qualifications && (
            <div className="job-detail-description">
              <strong>Preferred qualifications</strong>
              <br />
              {job.preferred_qualifications}
            </div>
          )}
          {job.required_skills?.length > 0 && (
            <div className="job-detail-description">
              <strong>Required skills</strong>
              <br />
              {job.required_skills.join(', ')}
            </div>
          )}
        </section>

        <aside className="job-match-panel">
          <h3>Resume and actions</h3>
          <label className="form-label" htmlFor="job-resume">Resume for matching</label>
          <select
            className="form-select"
            id="job-resume"
            onChange={(event) => setResumeId(event.target.value)}
            value={resumeId}
          >
            <option value="">Use approved profile only</option>
            {resumes.map((resume) => (
              <option key={resume.id} value={resume.id}>{resume.title}</option>
            ))}
          </select>
          <div className="job-detail__actions">
            <button className="btn btn-outline-primary btn-sm" disabled={busy === 'save'} onClick={handleSave} type="button">
              Save job
            </button>
            <button className="btn btn-outline-danger btn-sm" disabled={busy === 'unsave'} onClick={handleUnsave} type="button">
              Remove saved
            </button>
            <button className="btn btn-primary btn-sm" disabled={busy === 'match'} onClick={handleMatch} type="button">
              Analyze compatibility
            </button>
            <button
              className="btn btn-outline-primary btn-sm"
              disabled={busy === 'application'}
              onClick={handleCreateApplication}
              type="button"
            >
              Start tracking
            </button>
            <a
              className="btn btn-outline-secondary btn-sm"
              href={job.external_url}
              rel="noopener noreferrer"
              target="_blank"
            >
              Open external application
              <i className="bi bi-box-arrow-up-right ms-1" aria-hidden="true" />
            </a>
          </div>

          {result && (
            <div className="mt-4">
              <div className="job-match-score">{result.overall_score}/100</div>
              <p className="small text-muted">{result.methodology.description}</p>
              {Object.entries(result.category_scores ?? {}).map(([category, score]) => (
                <div className="job-match-category" key={category}>
                  <span>{category.replaceAll('_', ' ')}</span>
                  <strong>{score}/100</strong>
                </div>
              ))}
              <div className="job-match-section">
                <h4>Matching skills</h4>
                <p>{result.matching_skills?.join(', ') || 'None identified'}</p>
              </div>
              <div className="job-match-section">
                <h4>Missing skills</h4>
                <p>{result.missing_skills?.join(', ') || 'None identified'}</p>
              </div>
              <div className="job-match-section">
                <h4>Recommendations</h4>
                <ul>
                  {(result.reasons ?? []).map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

export default JobDetailPage
