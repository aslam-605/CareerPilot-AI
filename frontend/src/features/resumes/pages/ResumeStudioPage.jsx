import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import '../resumeStudio.css'
import EmptyState from '../../../components/ui/EmptyState.jsx'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import {
  createResume,
  deleteResume,
  duplicateResume,
  getResume,
  getResumeErrorMessage,
  getResumes,
  setPrimaryResume,
} from '../../../services/resumes.js'

const templates = [
  { value: 'professional', label: 'Professional' },
  { value: 'modern', label: 'Modern' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'ats', label: 'ATS Friendly' },
  { value: 'executive', label: 'Professional Executive' },
]

async function fetchResumesWithDetails() {
  const list = await getResumes()
  return Promise.all(list.map((resume) => getResume(resume.id)))
}

function completionPercentage(resume) {
  const checks = [
    Boolean(resume.full_name && resume.email),
    Boolean(resume.professional_title),
    Boolean(resume.professional_summary),
    resume.education?.length > 0,
    resume.experience?.length > 0,
    resume.projects?.length > 0,
    resume.skills?.length > 0,
    resume.certifications?.length > 0,
  ]
  return Math.round((checks.filter(Boolean).length / checks.length) * 100)
}

function formatDate(value) {
  if (!value) return 'Not saved yet'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
}

function ResumeStudioPage() {
  const navigate = useNavigate()
  const [resumes, setResumes] = useState([])
  const [loading, setLoading] = useState(true)
  const [listLoadFailed, setListLoadFailed] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [template, setTemplate] = useState('professional')
  const [busyResumeId, setBusyResumeId] = useState(null)
  const [busyAction, setBusyAction] = useState('')

  const loadResumes = useCallback(async () => {
    try {
      const loadedResumes = await fetchResumesWithDetails()
      setResumes(loadedResumes)
      setListLoadFailed(false)
      setError('')
    } catch (loadError) {
      setListLoadFailed(true)
      setError(getResumeErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchResumesWithDetails()
      .then((details) => {
        if (active) {
          setResumes(details)
          setListLoadFailed(false)
        }
      })
      .catch((loadError) => {
        if (active) {
          setListLoadFailed(true)
          setError(getResumeErrorMessage(loadError))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function handleCreate(event) {
    event.preventDefault()
    if (creating) return
    setCreating(true)
    setError('')
    try {
      const resume = await createResume({ title: title.trim(), template })
      navigate(`/resume-studio/${resume.id}/edit`)
    } catch (createError) {
      setError(getResumeErrorMessage(createError))
      setCreating(false)
    }
  }

  async function handleDuplicate(resume) {
    setBusyResumeId(resume.id)
    setBusyAction('duplicate')
    setError('')
    setNotice('')
    try {
      const duplicate = await duplicateResume(resume.id)
      await loadResumes()
      setNotice(`“${duplicate.title}” was duplicated.`)
    } catch (duplicateError) {
      setError(getResumeErrorMessage(duplicateError))
    } finally {
      setBusyResumeId(null)
      setBusyAction('')
    }
  }

  async function handleDelete(resume) {
    if (!window.confirm(`Delete “${resume.title}”? This cannot be undone.`)) return
    setBusyResumeId(resume.id)
    setBusyAction('delete')
    setError('')
    setNotice('')
    try {
      await deleteResume(resume.id)
      setResumes((current) => current.filter((item) => item.id !== resume.id))
      setNotice(`“${resume.title}” was deleted.`)
    } catch (deleteError) {
      setError(getResumeErrorMessage(deleteError))
    } finally {
      setBusyResumeId(null)
      setBusyAction('')
    }
  }

  async function handleSetPrimary(resume) {
    setBusyResumeId(resume.id)
    setBusyAction('primary')
    setError('')
    setNotice('')
    try {
      await setPrimaryResume(resume.id)
      await loadResumes()
      setNotice(`“${resume.title}” is now your primary resume.`)
    } catch (primaryError) {
      setError(getResumeErrorMessage(primaryError))
    } finally {
      setBusyResumeId(null)
      setBusyAction('')
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Resume Studio"
        title="My Resumes"
        description="Create, edit, and organize resume versions using your own saved information."
        action={
          <button
            className="btn btn-primary"
            onClick={() => setCreateOpen((open) => !open)}
            type="button"
          >
            <i className="bi bi-plus-lg me-2" aria-hidden="true" />
            Create Resume
          </button>
        }
      />

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
          <button
            className="btn btn-sm btn-outline-danger ms-3"
            onClick={() => {
              setLoading(true)
              setError('')
              loadResumes()
            }}
            type="button"
          >
            Retry
          </button>
        </div>
      )}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      {createOpen && (
        <section className="workspace-panel resume-create-panel">
          <div className="workspace-panel__heading">
            <div>
              <p className="page-header__eyebrow">New document</p>
              <h2>Create a resume</h2>
            </div>
          </div>
          <form className="row g-3 align-items-end" onSubmit={handleCreate}>
            <div className="col-12 col-md-6">
              <label className="form-label" htmlFor="resume-title">Resume title</label>
              <input
                autoFocus
                className="form-control"
                id="resume-title"
                maxLength={160}
                onChange={(event) => setTitle(event.target.value)}
                required
                value={title}
              />
            </div>
            <div className="col-12 col-md-4">
              <label className="form-label" htmlFor="resume-template">Template</label>
              <select
                className="form-select"
                id="resume-template"
                onChange={(event) => setTemplate(event.target.value)}
                value={template}
              >
                {templates.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </div>
            <div className="col-12 col-md-2 d-flex gap-2">
              <button className="btn btn-primary flex-grow-1" disabled={creating} type="submit">
                {creating ? 'Creating…' : 'Create'}
              </button>
              <button
                className="btn btn-outline-secondary"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
                type="button"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="resume-overview" aria-label="Resume overview">
        <div className="resume-overview__item">
          <span className="resume-overview__icon"><i className="bi bi-files" aria-hidden="true" /></span>
          <div>
            <small>Total resumes</small>
            <strong>
              {loading ? '…' : listLoadFailed && resumes.length === 0 ? 'Unavailable' : resumes.length}
            </strong>
          </div>
        </div>
        <div className="resume-overview__item">
          <span className="resume-overview__icon"><i className="bi bi-clock-history" aria-hidden="true" /></span>
          <div>
            <small>Recently updated</small>
            <strong>
              {resumes[0]
                ? formatDate(resumes[0].updated_at)
                : loading
                  ? '…'
                  : listLoadFailed
                    ? 'Unavailable'
                    : 'None yet'}
            </strong>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="workspace-panel resume-loading" role="status">
          <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
          Loading your resumes…
        </div>
      ) : listLoadFailed && resumes.length === 0 ? (
        <section className="workspace-panel" role="status">
          <h2>Resumes could not be loaded</h2>
          <p>Retry the request to check your saved resumes. No empty-state result is available yet.</p>
        </section>
      ) : resumes.length === 0 ? (
        <section className="workspace-panel">
          <EmptyState
            action={
              <button
                className="btn btn-primary"
                onClick={() => setCreateOpen(true)}
                type="button"
              >
                Create your first resume
              </button>
            }
            description="Start with a blank resume, then add your own education, experience, skills, and projects."
            icon="bi-file-earmark-plus"
            title="Your resume workspace is ready"
          />
        </section>
      ) : (
        <section className="resume-grid" aria-label="Saved resumes">
          {resumes.map((resume) => (
            <article className="workspace-panel resume-card" key={resume.id}>
              <div className="resume-card__topline">
                <span className="resume-template-badge">{resume.template}</span>
                {resume.is_primary ? (
                  <span className="resume-primary-badge">
                    <i className="bi bi-star-fill" aria-hidden="true" /> Primary
                  </span>
                ) : (
                  <span className="resume-saved-badge">
                    <i className="bi bi-check-circle-fill" aria-hidden="true" /> Saved
                  </span>
                )}
              </div>
              <h2>{resume.title}</h2>
              <p className="resume-card__role">
                {resume.target_job_title || resume.professional_title || 'Professional title not added'}
              </p>
              {resume.target_company && (
                <p className="resume-card__company">
                  <i className="bi bi-building me-1" aria-hidden="true" />
                  {resume.target_company}
                </p>
              )}
              <div className="resume-card__meta">
                <span><i className="bi bi-calendar3 me-1" aria-hidden="true" />Updated {formatDate(resume.updated_at)}</span>
                <span className={`resume-status resume-status--${resume.status ?? 'draft'}`}>
                  {resume.status === 'completed' ? 'Completed' : 'Draft'}
                </span>
              </div>
              <div className="resume-completion">
                <div className="resume-completion__label">
                  <span>Content completeness</span>
                  <strong>{completionPercentage(resume)}%</strong>
                </div>
                <div
                  aria-label={`${completionPercentage(resume)} percent complete`}
                  aria-valuemax="100"
                  aria-valuemin="0"
                  aria-valuenow={completionPercentage(resume)}
                  className="progress"
                  role="progressbar"
                >
                  <div
                    className="progress-bar"
                    style={{ width: `${completionPercentage(resume)}%` }}
                  />
                </div>
              </div>
              <div className="resume-card__actions">
                <Link
                  className="btn btn-primary btn-sm"
                  to={`/resume-studio/${resume.id}/edit`}
                >
                  <i className="bi bi-pencil-square me-1" aria-hidden="true" /> Open / Edit
                </Link>
                <button
                  aria-label={`${resume.is_primary ? 'Primary resume' : `Set ${resume.title} as primary`}`}
                  className="btn btn-outline-primary btn-sm"
                  disabled={busyResumeId !== null || resume.is_primary}
                  onClick={() => handleSetPrimary(resume)}
                  type="button"
                >
                  {busyResumeId === resume.id && busyAction === 'primary'
                    ? 'Setting…'
                    : <i className="bi bi-star" aria-hidden="true" />}
                </button>
                <button
                  aria-label={`Duplicate ${resume.title}`}
                  className="btn btn-outline-secondary btn-sm"
                  disabled={busyResumeId !== null}
                  onClick={() => handleDuplicate(resume)}
                  type="button"
                >
                  {busyResumeId === resume.id && busyAction === 'duplicate'
                    ? 'Duplicating…'
                    : <i className="bi bi-copy" aria-hidden="true" />}
                </button>
                <button
                  aria-label={`Delete ${resume.title}`}
                  className="btn btn-outline-danger btn-sm"
                  disabled={busyResumeId !== null}
                  onClick={() => handleDelete(resume)}
                  type="button"
                >
                  {busyResumeId === resume.id && busyAction === 'delete'
                    ? 'Deleting…'
                    : <i className="bi bi-trash" aria-hidden="true" />}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  )
}

export default ResumeStudioPage
