import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import EmptyState from '../../../components/ui/EmptyState.jsx'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import { isAIDemoMode } from '../../../services/aiMode.js'
import {
  acceptSuggestion,
  getAIProfileContext,
  getMemoryErrorMessage,
  getMemoryHistory,
  getMemoryStatus,
  getPendingSuggestions,
  rejectSuggestion,
  synchronizeMemory,
} from '../services/aiMemory.js'

const contextSections = [
  { key: 'personal_information', title: 'Personal information', icon: 'bi-person-vcard' },
  { key: 'professional_summary', title: 'Professional summary', icon: 'bi-card-text' },
  { key: 'education', title: 'Education', icon: 'bi-mortarboard' },
  { key: 'skills', title: 'Skills', icon: 'bi-stars' },
  { key: 'projects', title: 'Projects', icon: 'bi-kanban' },
  { key: 'experience', title: 'Experience', icon: 'bi-briefcase' },
  { key: 'certifications', title: 'Certifications', icon: 'bi-patch-check' },
  { key: 'career_preferences', title: 'Career preferences', icon: 'bi-sliders' },
  { key: 'career_goals', title: 'Career goals', icon: 'bi-compass' },
]

const fieldLabels = {
  full_name: 'Full name',
  current_location: 'Current location',
  headline: 'Professional headline',
  professional_summary: 'Professional summary',
  preferred_job_roles: 'Preferred job roles',
  preferred_locations: 'Preferred locations',
  preferred_work_mode: 'Preferred work mode',
  preferred_employment_type: 'Preferred employment type',
  expected_salary_min: 'Minimum expected salary',
  expected_salary_max: 'Maximum expected salary',
  short_term_goal: 'Short-term goal',
  long_term_goal: 'Long-term goal',
  target_role: 'Target role',
  target_industry: 'Target industry',
  target_completion_date: 'Target completion date',
  institution: 'Institution',
  degree: 'Degree',
  field_of_study: 'Field of study',
  start_date: 'Start date',
  end_date: 'End date',
  currently_studying: 'Currently studying',
  grade: 'Grade',
  company_name: 'Company',
  job_title: 'Job title',
  employment_type: 'Employment type',
  currently_working: 'Currently working',
  technologies_used: 'Technologies used',
  proficiency_level: 'Proficiency',
  years_of_experience: 'Years of experience',
  title: 'Project title',
  project_url: 'Project URL',
  github_url: 'GitHub URL',
  name: 'Name',
  issuing_organization: 'Issuing organization',
  issue_date: 'Issue date',
  expiry_date: 'Expiry date',
  credential_url: 'Credential URL',
}

function humanize(value) {
  return String(value ?? '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function fieldLabel(value) {
  return fieldLabels[value] ?? humanize(value)
}

function formatValue(value) {
  if (value === null || value === undefined || value === '') return 'Not provided'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) {
    return value.length ? value.map(formatValue).join(', ') : 'Not provided'
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .filter(([key]) => key !== 'id')
      .map(([key, item]) => `${fieldLabel(key)}: ${formatValue(item)}`)
      .join(' · ') || 'Not provided'
  }
  return String(value)
}

function countFacts(value) {
  if (Array.isArray(value)) {
    return value.reduce((total, item) => total + countFacts(item), 0)
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce(
      (total, [key, item]) => total + (key === 'id' ? 0 : countFacts(item)),
      0,
    )
  }
  return value === null || value === undefined || value === '' ? 0 : 1
}

function hasFacts(value) {
  return countFacts(value) > 0
}

function formatTimestamp(value) {
  if (!value) return 'Not available'
  const timestamp = new Date(value)
  return Number.isNaN(timestamp.getTime())
    ? 'Not available'
    : timestamp.toLocaleString()
}

function MemorySection({ section, value }) {
  const entries = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? [value]
      : []
  const populated = entries.filter(hasFacts)

  return (
    <article className="workspace-panel memory-section">
      <div className="memory-section__heading">
        <span className="metric-card__icon" aria-hidden="true">
          <i className={`bi ${section.icon}`} />
        </span>
        <div>
          <h3>{section.title}</h3>
          <span className={`memory-badge${populated.length ? ' memory-badge--approved' : ''}`}>
            {populated.length ? 'Approved' : 'Not added'}
          </span>
        </div>
      </div>
      {populated.length ? (
        <div className="memory-section__records">
          {populated.map((record, index) => (
            <dl className="memory-facts" key={record.id ?? `${section.key}-${index}`}>
              {Object.entries(record)
                .filter(([key]) => key !== 'id')
                .map(([key, item]) => (
                  <div className="memory-fact" key={key}>
                    <dt>{fieldLabel(key)}</dt>
                    <dd>{formatValue(item)}</dd>
                  </div>
                ))}
            </dl>
          ))}
        </div>
      ) : (
        <p className="memory-section__empty">
          No information has been saved in this section yet.
        </p>
      )}
      <Link className="memory-edit-link" to="/onboarding">
        Edit profile <i className="bi bi-arrow-up-right" aria-hidden="true" />
      </Link>
    </article>
  )
}

function HistoryTable({ history }) {
  if (history.length === 0) {
    return (
      <EmptyState
        icon="bi-clock-history"
        title="No profile changes yet"
        description="Changes you make to your saved profile will appear here."
      />
    )
  }

  return (
    <div
      className="table-responsive memory-table-wrap"
      role="region"
      aria-label="Profile change history"
      tabIndex={0}
    >
      <table className="table align-middle memory-table">
        <thead>
          <tr>
            <th scope="col">Section</th>
            <th scope="col">Field</th>
            <th scope="col">Previous value</th>
            <th scope="col">New value</th>
            <th scope="col">Source / status</th>
            <th scope="col">Changed</th>
          </tr>
        </thead>
        <tbody>
          {history.map((item) => (
            <tr key={item.id}>
              <td>{humanize(item.section)}</td>
              <td>{fieldLabel(item.field_name)}</td>
              <td className="memory-table__value">{formatValue(item.previous_value)}</td>
              <td className="memory-table__value">{formatValue(item.new_value)}</td>
              <td>
                <span>{humanize(item.source)}</span>
                <span className="memory-table__status">{humanize(item.confirmation_status)}</span>
              </td>
              <td>{formatTimestamp(item.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SuggestionCard({ suggestion, processing, anyProcessing, onAction }) {
  return (
    <article className="memory-suggestion" aria-label={`${fieldLabel(suggestion.field_name)} suggestion`}>
      <div className="memory-suggestion__heading">
        <div>
          <p className="page-header__eyebrow">{humanize(suggestion.section)}</p>
          <h3>{fieldLabel(suggestion.field_name)}</h3>
        </div>
        <span className="memory-badge memory-badge--pending">Needs your review</span>
      </div>
      <dl className="memory-suggestion__values">
        <div>
          <dt>Existing approved value</dt>
          <dd>{formatValue(suggestion.previous_value)}</dd>
        </div>
        <div>
          <dt>Proposed value</dt>
          <dd>{formatValue(suggestion.new_value)}</dd>
        </div>
      </dl>
      <p className="memory-suggestion__meta">
        {humanize(suggestion.source)} · {formatTimestamp(suggestion.created_at)}
      </p>
      <div className="memory-suggestion__actions">
        <button
          className="btn btn-primary"
          type="button"
          disabled={anyProcessing}
          aria-label={`Accept ${fieldLabel(suggestion.field_name)} suggestion`}
          onClick={() => onAction(suggestion, 'accept')}
        >
          {processing ? (
            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
          ) : (
            <i className="bi bi-check2 me-2" aria-hidden="true" />
          )}
          Accept
        </button>
        <button
          className="btn btn-outline-secondary"
          type="button"
          disabled={anyProcessing}
          aria-label={`Reject ${fieldLabel(suggestion.field_name)} suggestion`}
          onClick={() => onAction(suggestion, 'reject')}
        >
          {processing ? (
            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
          ) : (
            <i className="bi bi-x-lg me-2" aria-hidden="true" />
          )}
          Reject
        </button>
      </div>
    </article>
  )
}

function fetchMemoryData() {
  return Promise.allSettled([
    getAIProfileContext(),
    getMemoryStatus(),
    getMemoryHistory(),
    getPendingSuggestions(),
  ])
}

function AIMemoryPage() {
  const [context, setContext] = useState(null)
  const [status, setStatus] = useState(null)
  const [history, setHistory] = useState(null)
  const [suggestions, setSuggestions] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [processingId, setProcessingId] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const syncInProgress = useRef(false)

  const applyMemoryResults = useCallback((results) => {
    if (results[0].status === 'fulfilled') setContext(results[0].value)
    if (results[1].status === 'fulfilled') setStatus(results[1].value)
    if (results[2].status === 'fulfilled') setHistory(results[2].value)
    if (results[3].status === 'fulfilled') setSuggestions(results[3].value)

    const failedResult = results.find((result) => result.status === 'rejected')
    setErrorMessage('')
    if (failedResult) {
      setErrorMessage(getMemoryErrorMessage(failedResult.reason))
    }
    return !failedResult
  }, [])

  const loadMemory = useCallback(async () => {
    return applyMemoryResults(await fetchMemoryData())
  }, [applyMemoryResults])

  // The initial load updates state only after its API requests settle.
  useEffect(() => {
    let active = true
    void fetchMemoryData().then((results) => {
      if (!active) return
      applyMemoryResults(results)
      setIsLoading(false)
    })
    return () => {
      active = false
    }
  }, [applyMemoryResults])

  async function handleSync() {
    if (syncInProgress.current) return
    syncInProgress.current = true
    setIsSyncing(true)
    setErrorMessage('')
    setNotice('')
    try {
      const confirmedStatus = await synchronizeMemory()
      setStatus(confirmedStatus)
      setNotice('Your AI memory was synchronized successfully.')
      await loadMemory()
    } catch (error) {
      setErrorMessage(getMemoryErrorMessage(error))
    } finally {
      syncInProgress.current = false
      setIsSyncing(false)
    }
  }

  async function handleSuggestionAction(suggestion, action) {
    const actionLabel = action === 'accept' ? 'accept this suggestion' : 'reject this suggestion'
    if (!window.confirm(`Are you sure you want to ${actionLabel}?`)) return

    setProcessingId(suggestion.id)
    setErrorMessage('')
    setNotice('')
    try {
      if (action === 'accept') {
        await acceptSuggestion(suggestion.id)
      } else {
        await rejectSuggestion(suggestion.id)
      }
      setNotice(
        action === 'accept'
          ? 'The suggestion was accepted and your approved context was refreshed.'
          : 'The suggestion was rejected.',
      )
      await loadMemory()
    } catch (error) {
      setErrorMessage(getMemoryErrorMessage(error))
    } finally {
      setProcessingId(null)
    }
  }

  const sections = context?.sections ?? {}
  const populatedSectionCount = contextSections.reduce(
    (total, section) => total + (hasFacts(sections[section.key]) ? 1 : 0),
    0,
  )
  const factCount = contextSections.reduce(
    (total, section) => total + countFacts(sections[section.key]),
    0,
  )
  const isContextEmpty = context && factCount === 0
  const synced = status?.sync_status === 'synced' && status?.needs_refresh === false
  const statusFailed = status?.sync_status === 'failed'
  const demoMode =
    isAIDemoMode(context) ||
    isAIDemoMode(status) ||
    isAIDemoMode(history) ||
    isAIDemoMode(suggestions)
  const statusPending = status?.sync_status === 'pending' || status?.needs_refresh
  const statusIcon = synced
    ? 'bi-check2-circle'
    : statusFailed
      ? 'bi-exclamation-circle'
      : statusPending
        ? 'bi-arrow-repeat'
        : 'bi-clock-history'
  const statusTone = synced
    ? ' memory-status-card__icon--synced'
    : statusFailed
      ? ' memory-status-card__icon--failed'
      : statusPending
        ? ' memory-status-card__icon--pending'
        : ''

  return (
    <div className="ai-memory-page" aria-busy={isLoading || isSyncing}>
      <PageHeader
        eyebrow="Personalization"
        title="AI Memory"
        description="Review the approved professional information used to personalize future CareerPilot features."
        action={
          <button
            className="btn btn-primary"
            type="button"
            disabled={isSyncing}
            aria-label={isSyncing ? 'Synchronizing AI memory' : 'Sync now'}
            onClick={handleSync}
          >
            {isSyncing ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
                Syncing…
              </>
            ) : (
              <>
                <i className="bi bi-arrow-repeat me-2" aria-hidden="true" />
                Sync now
              </>
            )}
          </button>
        }
      />

      {errorMessage && (
        <div className="alert alert-danger" role="alert" aria-live="assertive">
          <i className="bi bi-exclamation-circle me-2" aria-hidden="true" />
          {errorMessage}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status" aria-live="polite">
          <i className="bi bi-check-circle me-2" aria-hidden="true" />
          {notice}
        </div>
      )}
      {demoMode && (
        <div className="alert alert-info" role="note">
          Demo AI responses are fictional examples and are not added to approved memory. The
          profile facts shown below remain your actual saved information.
        </div>
      )}

      {isLoading ? (
        <div className="memory-loading" role="status">
          <span className="spinner-border spinner-border-sm" aria-hidden="true" />
          Loading your approved memory…
        </div>
      ) : (
        <>
          <section className="memory-overview" aria-label="Memory synchronization overview">
            <article className="workspace-panel memory-status-card" aria-live="polite">
              <div className={`memory-status-card__icon${statusTone}`} aria-hidden="true">
                <i className={`bi ${statusIcon}`} />
              </div>
              <div className="memory-status-card__body">
                <p className="page-header__eyebrow">Synchronization</p>
                <h3>
                  {status
                    ? synced
                      ? 'Up to date'
                      : status.needs_refresh
                        ? 'Refresh needed'
                        : humanize(status.sync_status)
                    : 'Status unavailable'}
                </h3>
                <p>
                  {status
                    ? `Context version ${status.context_version ?? '—'}`
                    : 'The synchronization status could not be loaded.'}
                </p>
              </div>
              <span
                className={[
                  'memory-status-pill',
                  synced ? 'memory-status-pill--synced' : '',
                  statusFailed ? 'memory-status-pill--failed' : '',
                  statusPending && !statusFailed ? 'memory-status-pill--pending' : '',
                ].filter(Boolean).join(' ')}
              >
                {synced
                  ? 'Synced'
                  : status?.needs_refresh
                    ? 'Refresh needed'
                    : status
                      ? humanize(status.sync_status)
                      : 'Unavailable'}
              </span>
            </article>

            <article className="workspace-panel memory-overview-metric">
              <span className="metric-card__icon" aria-hidden="true">
                <i className="bi bi-grid" />
              </span>
              <p className="metric-card__label">Approved sections</p>
              <strong className="metric-card__value">
                {context ? `${populatedSectionCount} of ${contextSections.length}` : 'Unavailable'}
              </strong>
              <p className="metric-card__description">
                {context ? `${factCount} saved facts` : 'Context could not be loaded.'}
              </p>
            </article>

            <article className="workspace-panel memory-overview-metric">
              <span className="metric-card__icon" aria-hidden="true">
                <i className="bi bi-clock-history" />
              </span>
              <p className="metric-card__label">Last synchronized</p>
              <strong className="memory-timestamp">
                {formatTimestamp(status?.last_synced_at)}
              </strong>
              <p className="metric-card__description">
                Last updated: {formatTimestamp(context?.metadata?.last_updated_at)}
              </p>
            </article>
          </section>

          <section className="memory-content-section" aria-labelledby="approved-memory-heading">
            <div className="memory-content-heading">
              <div>
                <p className="page-header__eyebrow">Your saved information</p>
                <h2 id="approved-memory-heading">Approved AI context</h2>
                <p>Only saved information appears here. Suggestions are kept separate until you review them.</p>
              </div>
              {context?.metadata?.approval_status && (
                <span className="memory-badge memory-badge--approved">
                  {humanize(context.metadata.approval_status)} context
                </span>
              )}
            </div>

            {context === null ? (
              <div className="alert alert-light border" role="status">
                Approved context is unavailable. Your saved profile data has not been changed.
              </div>
            ) : isContextEmpty ? (
              <div className="workspace-panel">
                <EmptyState
                  icon="bi-person-plus"
                  title="Your AI memory is empty"
                  description="Add information to your profile to create approved context. Nothing has been invented or added for you."
                  action={
                    <Link className="btn btn-outline-primary" to="/onboarding">
                      Add profile information
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="memory-context-grid">
                {contextSections.map((section) => (
                  <MemorySection
                    key={section.key}
                    section={section}
                    value={sections[section.key]}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="memory-content-section" aria-labelledby="suggestions-heading">
            <div className="memory-content-heading">
              <div>
                <p className="page-header__eyebrow">Review required</p>
                <h2 id="suggestions-heading">Pending suggestions</h2>
                <p>Imported or generated suggestions never change your profile unless you approve them.</p>
              </div>
              {suggestions?.length > 0 && (
                <span className="memory-badge memory-badge--pending">
                  {suggestions.length} pending
                </span>
              )}
            </div>
            {suggestions === null ? (
              <div className="alert alert-light border" role="status">
                Pending suggestions are unavailable right now.
              </div>
            ) : suggestions.length === 0 ? (
              <div className="workspace-panel">
                <EmptyState
                  icon="bi-inbox"
                  title="No pending suggestions"
                  description="Suggestions will appear here for your review. Your approved profile will not be changed automatically."
                />
              </div>
            ) : (
              <div className="memory-suggestions">
                {suggestions.map((suggestion) => (
                  <SuggestionCard
                    key={suggestion.id}
                    suggestion={suggestion}
                    processing={processingId === suggestion.id}
                    anyProcessing={processingId !== null}
                    onAction={handleSuggestionAction}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="memory-content-section" aria-labelledby="history-heading">
            <div className="memory-content-heading">
              <div>
                <p className="page-header__eyebrow">Audit trail</p>
                <h2 id="history-heading">Profile change history</h2>
                <p>See what changed, where it came from and whether it was confirmed.</p>
              </div>
            </div>
            <div className="workspace-panel memory-history-panel">
              {history === null ? (
                <p className="memory-section__empty" role="status">
                  Change history is unavailable right now.
                </p>
              ) : (
                <HistoryTable history={history} />
              )}
            </div>
          </section>

          <div className="memory-footer-note">
            <i className="bi bi-shield-check" aria-hidden="true" />
            <span>Your memory is private to your account. No external AI provider is contacted from this page.</span>
          </div>
        </>
      )}
    </div>
  )
}

export default AIMemoryPage
