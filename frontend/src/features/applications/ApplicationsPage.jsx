import { useEffect, useMemo, useState } from 'react'

import './applications.css'
import PageHeader from '../../components/ui/PageHeader.jsx'
import EmptyState from '../../components/ui/EmptyState.jsx'
import {
  createApplication,
  deleteApplication,
  getApplications,
  updateApplication,
  updateApplicationStatus,
} from './applicationsService.js'

const statuses = [
  'saved',
  'preparing',
  'ready_to_apply',
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
]

function ApplicationsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [company, setCompany] = useState('')
  const [draft, setDraft] = useState({
    company_name: '',
    job_title: '',
    job_url: '',
    location: '',
    status: 'saved',
  })

  async function loadApplications() {
    setLoading(true)
    setError('')
    try {
      setData(await getApplications({ q, status, company }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    getApplications({ q: '', status: '', company: '' })
      .then((result) => {
        if (active) setData(result)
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

  async function handleCreate(event) {
    event.preventDefault()
    setError('')
    try {
      await createApplication(draft)
      setNotice('Application created.')
      setCreateOpen(false)
      await loadApplications()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function handleStatus(application, nextStatus) {
    try {
      const confirmSubmission =
        nextStatus === 'applied' &&
        !window.confirm('Did you personally submit this application and want to mark it Applied?')
      if (confirmSubmission) return
      await updateApplicationStatus(
        application.id,
        nextStatus,
        nextStatus === 'applied',
      )
      setNotice('Application status updated.')
      await loadApplications()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function handleNotes(application) {
    const notes = window.prompt('Notes', application.notes || '')
    if (notes === null) return
    try {
      await updateApplication(application.id, { notes })
      setNotice('Notes updated.')
      await loadApplications()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function handleDelete(application) {
    if (!window.confirm(`Delete the application for ${application.company_name}?`)) return
    try {
      await deleteApplication(application.id)
      setNotice('Application deleted.')
      await loadApplications()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const applications = useMemo(() => data?.results ?? [], [data])
  const summary = data?.summary

  return (
    <div className="applications-page">
      <PageHeader
        eyebrow="Career workflow"
        title="Applications"
        description="Track opportunities without confusing form activity with confirmed submission."
        action={
          <button className="btn btn-primary" onClick={() => setCreateOpen((open) => !open)} type="button">
            <i className="bi bi-plus-lg me-2" />
            Add application
          </button>
        }
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      {createOpen && (
        <form className="application-create-panel" onSubmit={handleCreate}>
          <div className="row g-3">
            <div className="col-12 col-md-6">
              <label className="form-label" htmlFor="application-company">Company</label>
              <input className="form-control" id="application-company" required value={draft.company_name} onChange={(event) => setDraft((current) => ({ ...current, company_name: event.target.value }))} />
            </div>
            <div className="col-12 col-md-6">
              <label className="form-label" htmlFor="application-job-title">Job title</label>
              <input className="form-control" id="application-job-title" required value={draft.job_title} onChange={(event) => setDraft((current) => ({ ...current, job_title: event.target.value }))} />
            </div>
            <div className="col-12 col-md-6">
              <label className="form-label" htmlFor="application-url">Job URL</label>
              <input className="form-control" id="application-url" type="url" value={draft.job_url} onChange={(event) => setDraft((current) => ({ ...current, job_url: event.target.value }))} />
            </div>
            <div className="col-12 col-md-3">
              <label className="form-label" htmlFor="application-location">Location</label>
              <input className="form-control" id="application-location" value={draft.location} onChange={(event) => setDraft((current) => ({ ...current, location: event.target.value }))} />
            </div>
            <div className="col-12 col-md-3">
              <label className="form-label" htmlFor="application-status">Status</label>
              <select className="form-select" id="application-status" value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}>
                {statuses.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
              </select>
            </div>
            <div className="col-12 d-flex gap-2">
              <button className="btn btn-primary" type="submit">Create application</button>
              <button className="btn btn-outline-secondary" onClick={() => setCreateOpen(false)} type="button">Cancel</button>
            </div>
          </div>
        </form>
      )}

      {summary && (
        <div className="application-summary">
          {[
            ['Total', summary.total],
            ['Applied', summary.applied],
            ['Interviews', summary.interviews],
            ['Offers', summary.offers],
            ['Rejected', summary.rejected],
          ].map(([label, value]) => (
            <div className="application-summary__item" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="application-toolbar">
        <input className="form-control" aria-label="Search applications" placeholder="Search company or role" value={q} onChange={(event) => setQ(event.target.value)} />
        <input className="form-control" aria-label="Filter company" placeholder="Company" value={company} onChange={(event) => setCompany(event.target.value)} />
        <select className="form-select" aria-label="Filter status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {statuses.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
        </select>
        <button className="btn btn-outline-primary" onClick={loadApplications} type="button">Apply filters</button>
      </div>

      {loading ? (
        <div className="workspace-panel resume-loading" role="status">Loading applications…</div>
      ) : applications.length === 0 ? (
        <EmptyState icon="bi-kanban" title="No applications found" description="Create a draft from job discovery or add an application manually." />
      ) : (
        <div className="application-grid">
          {applications.map((application) => (
            <article className="application-card" key={application.id}>
              <span className="application-status-badge">{application.status.replaceAll('_', ' ')}</span>
              <h2>{application.job_title}</h2>
              <p className="application-card__company">{application.company_name}</p>
              <p className="application-card__meta">
                {application.location || 'Location unavailable'}
                {application.follow_up_date ? ` · Follow up ${application.follow_up_date}` : ''}
              </p>
              <div className="application-card__actions">
                <select
                  className="form-select form-select-sm"
                  aria-label={`Status for ${application.company_name}`}
                  value={application.status}
                  onChange={(event) => handleStatus(application, event.target.value)}
                >
                  {statuses.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
                </select>
                <button className="btn btn-outline-secondary btn-sm" onClick={() => handleNotes(application)} type="button">Notes</button>
                <button className="btn btn-outline-danger btn-sm" onClick={() => handleDelete(application)} type="button">Delete</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

export default ApplicationsPage
