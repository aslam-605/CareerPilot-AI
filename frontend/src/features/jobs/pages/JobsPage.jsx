import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import '../jobs.css'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import EmptyState from '../../../components/ui/EmptyState.jsx'
import {
  dismissJobRecommendation,
  getRecommendedJobs,
  getSavedJobs,
  saveJob,
  searchJobs,
  unsaveJob,
} from '../jobsService.js'

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleDateString()
}

function JobsPage() {
  const [tab, setTab] = useState('discover')
  const [jobs, setJobs] = useState([])
  const [saved, setSaved] = useState([])
  const [recommendations, setRecommendations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [filters, setFilters] = useState({
    q: '',
    location: '',
    skills: '',
    work_arrangement: '',
    employment_type: '',
    experience_level: '',
    fresher: false,
  })

  async function loadJobs(nextPage = page) {
    setLoading(true)
    setError('')
    try {
      const data = await searchJobs({ ...filters, page: nextPage, page_size: 20 })
      setJobs(data.results ?? [])
      setPage(data.page ?? nextPage)
      setTotalPages(data.total_pages ?? 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  async function loadSaved() {
    setLoading(true)
    setError('')
    try {
      setSaved(await getSavedJobs())
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  async function loadRecommendations() {
    setLoading(true)
    setError('')
    try {
      setRecommendations(await getRecommendedJobs())
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    searchJobs({ page: 1, page_size: 20 })
      .then((data) => {
        if (!active) return
        setJobs(data.results ?? [])
        setPage(data.page ?? 1)
        setTotalPages(data.total_pages ?? 1)
        setError('')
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

  function changeTab(nextTab) {
    setTab(nextTab)
    setNotice('')
    setError('')
    if (nextTab === 'saved') void loadSaved()
    if (nextTab === 'recommended') void loadRecommendations()
  }

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }))
  }

  function submitSearch(event) {
    event.preventDefault()
    setPage(1)
    void loadJobs(1)
  }

  async function handleSave(job) {
    try {
      await saveJob(job.id)
      setNotice(`Saved “${job.title}”`)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function handleUnsave(job) {
    try {
      await unsaveJob(job.id)
      setSaved((current) => current.filter((item) => item.job.id !== job.id))
      setNotice(`Removed “${job.title}”`)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function handleDismiss(job) {
    try {
      await dismissJobRecommendation(job.id)
      setRecommendations((current) => current.filter((item) => item.job.id !== job.id))
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const visibleItems = useMemo(() => {
    if (tab === 'saved') return saved.map((item) => item.job)
    if (tab === 'recommended') return recommendations.map((item) => item.job)
    return jobs
  }, [tab, saved, recommendations, jobs])

  return (
    <div className="jobs-page">
      <PageHeader
        eyebrow="Job discovery"
        title="Discover opportunities"
        description="Search real public listings and compare them with your approved profile."
      />

      <div className="btn-group mb-3" aria-label="Job discovery views">
        <button
          className={`btn btn-${tab === 'discover' ? 'primary' : 'outline-primary'}`}
          onClick={() => changeTab('discover')}
          type="button"
        >
          Discover
        </button>
        <button
          className={`btn btn-${tab === 'recommended' ? 'primary' : 'outline-primary'}`}
          onClick={() => changeTab('recommended')}
          type="button"
        >
          Recommended
        </button>
        <button
          className={`btn btn-${tab === 'saved' ? 'primary' : 'outline-primary'}`}
          onClick={() => changeTab('saved')}
          type="button"
        >
          Saved
        </button>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
          {tab === 'discover' && (
            <button className="btn btn-sm btn-outline-danger ms-2" onClick={() => loadJobs(page)} type="button">
              Retry
            </button>
          )}
        </div>
      )}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      {tab === 'discover' && (
        <form className="jobs-search-panel" onSubmit={submitSearch}>
          <input
            className="form-control"
            aria-label="Search jobs"
            onChange={(event) => updateFilter('q', event.target.value)}
            placeholder="Job title, company or skill"
            value={filters.q}
          />
          <input
            className="form-control"
            aria-label="Location"
            onChange={(event) => updateFilter('location', event.target.value)}
            placeholder="Location"
            value={filters.location}
          />
          <select
            className="form-select"
            aria-label="Work arrangement"
            onChange={(event) => updateFilter('work_arrangement', event.target.value)}
            value={filters.work_arrangement}
          >
            <option value="">Any arrangement</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">Onsite</option>
          </select>
          <select
            className="form-select"
            aria-label="Employment type"
            onChange={(event) => updateFilter('employment_type', event.target.value)}
            value={filters.employment_type}
          >
            <option value="">Any employment</option>
            <option value="full_time">Full-time</option>
            <option value="part_time">Part-time</option>
            <option value="internship">Internship</option>
            <option value="contract">Contract</option>
          </select>
          <button className="btn btn-primary" type="submit">Search</button>
        </form>
      )}

      {loading ? (
        <div className="workspace-panel resume-loading" role="status">Loading jobs…</div>
      ) : visibleItems.length === 0 ? (
        <section className="workspace-panel">
          <EmptyState
            icon="bi-search"
            title={tab === 'saved' ? 'No saved jobs yet' : 'No matching jobs'}
            description="Try a broader search or check back after the public providers update their listings."
          />
        </section>
      ) : (
        <section className="jobs-grid" aria-label="Job listings">
          {visibleItems.map((job) => {
            const recommendation = tab === 'recommended'
              ? recommendations.find((item) => item.job.id === job.id)
              : null
            return (
              <article className="job-card" key={job.id}>
                <div className="job-card__top">
                  <span className="job-source-badge">{job.source}</span>
                  <span className="job-arrangement-badge">{job.work_arrangement}</span>
                </div>
                <h2>{job.title}</h2>
                <p className="job-card__company">{job.company || 'Company unavailable'}</p>
                <div className="job-card__meta">
                  <span><i className="bi bi-geo-alt me-1" />{job.location || 'Location unavailable'}</span>
                  <span>{job.employment_type.replaceAll('_', ' ')}</span>
                  {job.salary && <span>{job.salary}</span>}
                  <span>Posted {formatDate(job.publication_date)}</span>
                </div>
                {recommendation && (
                  <p className="job-card__description">
                    Recommended score: {recommendation.score}/100
                  </p>
                )}
                <p className="job-card__description">{job.description || 'Description unavailable.'}</p>
                <div className="job-card__actions">
                  <Link className="btn btn-primary btn-sm" to={`/jobs/${job.id}`}>
                    View details
                  </Link>
                  {tab === 'saved' ? (
                    <button className="btn btn-outline-danger btn-sm" onClick={() => handleUnsave(job)} type="button">
                      Remove
                    </button>
                  ) : (
                    <button className="btn btn-outline-primary btn-sm" onClick={() => handleSave(job)} type="button">
                      Save
                    </button>
                  )}
                  {tab === 'recommended' && (
                    <button className="btn btn-outline-secondary btn-sm" onClick={() => handleDismiss(job)} type="button">
                      Dismiss
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </section>
      )}

      {tab === 'discover' && (
        <div className="jobs-pagination">
          <button
            className="btn btn-outline-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => loadJobs(page - 1)}
            type="button"
          >
            Previous
          </button>
          <span className="text-muted small">Page {page} of {totalPages}</span>
          <button
            className="btn btn-outline-secondary btn-sm"
            disabled={page >= totalPages}
            onClick={() => loadJobs(page + 1)}
            type="button"
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}

export default JobsPage
