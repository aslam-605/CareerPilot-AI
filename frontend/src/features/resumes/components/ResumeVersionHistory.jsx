import { useState } from 'react'

import {
  createResumeVersion,
  getResumeErrorMessage,
  getResumeVersion,
  getResumeVersions,
  restoreResumeVersion,
} from '../../../services/resumes.js'

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString()
}

function ResumeVersionHistory({ resumeId, disabled, onError, onNotice, onRestored }) {
  const [versions, setVersions] = useState([])
  const [selectedVersion, setSelectedVersion] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)

  async function loadVersions() {
    setLoading(true)
    try {
      const savedVersions = await getResumeVersions(resumeId)
      setVersions(savedVersions)
      setLoaded(true)
    } catch (error) {
      onError(getResumeErrorMessage(error))
    } finally {
      setLoading(false)
    }
  }

  async function createSnapshot() {
    setBusy(true)
    try {
      const version = await createResumeVersion(resumeId)
      setVersions((current) => [version, ...current])
      onNotice(`Version ${version.version_number} saved.`)
    } catch (error) {
      onError(getResumeErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function inspectVersion(version) {
    try {
      setSelectedVersion(await getResumeVersion(resumeId, version.id))
    } catch (error) {
      onError(getResumeErrorMessage(error))
    }
  }

  async function restoreVersion(version) {
    if (!window.confirm(`Restore version ${version.version_number}? This creates a new snapshot and keeps previous history.`)) {
      return
    }
    setBusy(true)
    try {
      const restored = await restoreResumeVersion(resumeId, version.id)
      await loadVersions()
      setSelectedVersion(null)
      onNotice(`Version ${version.version_number} was restored.`)
      if (onRestored) await onRestored(restored)
    } catch (error) {
      onError(getResumeErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="resume-editor-panel" aria-labelledby="resume-history-title">
      <div className="resume-editor-panel__heading">
        <div>
          <h3 id="resume-history-title">Version history</h3>
          <p>Saved snapshots are read-only and preserve the resume at that point in time.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button
            className="btn btn-outline-secondary btn-sm"
            disabled={loading}
            onClick={loadVersions}
            type="button"
          >
            {loading ? 'Loading…' : loaded ? 'Refresh history' : 'View history'}
          </button>
          <button
            className="btn btn-primary btn-sm"
            disabled={disabled || busy}
            onClick={createSnapshot}
            type="button"
          >
            {busy ? 'Saving…' : 'Save snapshot'}
          </button>
        </div>
      </div>

      {loaded && versions.length === 0 && (
        <p className="resume-section-empty">No saved versions yet.</p>
      )}
      {versions.length > 0 && (
        <div className="resume-version-list">
          {versions.map((version) => (
            <article className="resume-version-item" key={version.id}>
              <div>
                <strong>Version {version.version_number}</strong>
                <small>{formatDate(version.created_at)} · {version.source.replaceAll('_', ' ')}</small>
              </div>
              <button
                className="btn btn-outline-primary btn-sm"
                onClick={() => inspectVersion(version)}
                type="button"
              >
                Inspect
              </button>
            </article>
          ))}
        </div>
      )}

      {selectedVersion && (
        <div className="resume-version-snapshot">
          <div className="resume-editor-panel__heading">
            <div>
              <h4>Version {selectedVersion.version_number} snapshot</h4>
              <p>{formatDate(selectedVersion.created_at)} · Read only</p>
            </div>
            <button
              aria-label="Close version snapshot"
              className="btn-close"
              onClick={() => setSelectedVersion(null)}
              type="button"
            />
          </div>
          <div className="resume-record-card__actions">
            <button
              className="btn btn-primary btn-sm"
              disabled={disabled || busy}
              onClick={() => restoreVersion(selectedVersion)}
              type="button"
            >
              {busy ? 'Restoring…' : 'Restore this version'}
            </button>
          </div>
          <pre>{JSON.stringify(selectedVersion.content_snapshot, null, 2)}</pre>
        </div>
      )}
    </section>
  )
}

export default ResumeVersionHistory
