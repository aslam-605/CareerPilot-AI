import { useEffect, useMemo, useState } from 'react'

import AIResumeFieldAssistant from './AIResumeFieldAssistant.jsx'

const assistantSections = {
  experience: {
    responsibilities: ['rewrite-bullets', 'improve-grammar'],
    achievements: ['rewrite-bullets', 'improve-grammar'],
  },
  projects: {
    description: ['generate-project-description', 'improve-grammar'],
  },
}

function createDraft(fields) {
  return Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.type === 'checkbox'
        ? false
        : field.type === 'array'
          ? ''
          : field.type === 'json'
            ? '[]'
            : '',
    ]),
  )
}

function fromRecord(record, fields) {
  return Object.fromEntries(
    fields.map((field) => {
      const value = record[field.name]
      if (field.type === 'array') return [field.name, (value ?? []).join(', ')]
      if (field.type === 'json') return [field.name, JSON.stringify(value ?? [], null, 2)]
      return [field.name, value ?? (field.type === 'checkbox' ? false : '')]
    }),
  )
}

function toApiValues(draft, fields) {
  const result = {}
  for (const field of fields) {
    const value = draft[field.name]
    if (field.type === 'array') {
      result[field.name] = value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    } else if (field.type === 'json') {
      try {
        result[field.name] = JSON.parse(value || '[]')
      } catch {
        throw new Error('Enter valid JSON for this section content.')
      }
    } else if (field.type === 'date' && value === '') {
      result[field.name] = null
    } else {
      result[field.name] = value
    }
  }
  return result
}

function isValidPeriod(draft, fields) {
  const start = fields.find((field) => field.name === 'start_date')
  const end = fields.find((field) => field.name === 'end_date')
  if (!start || !end || !draft[start.name] || !draft[end.name]) return true
  return draft[end.name] >= draft[start.name]
}

function FieldControl({ field, value, onChange, id }) {
  if (field.type === 'checkbox') {
    return (
      <div className="form-check">
        <input
          checked={Boolean(value)}
          className="form-check-input"
          id={id}
          onChange={(event) => onChange(event.target.checked)}
          type="checkbox"
        />
        <label className="form-check-label" htmlFor={id}>{field.label}</label>
      </div>
    )
  }

  if (field.type === 'select') {
    return (
      <select
        className="form-select"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        <option value="">Select an option</option>
        {field.options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    )
  }

  if (field.type === 'textarea' || field.type === 'json') {
    return (
      <textarea
        className="form-control"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        rows={field.type === 'json' ? 4 : 3}
        value={value}
      />
    )
  }

  return (
    <input
      className="form-control"
      id={id}
      maxLength={field.maxLength}
      onChange={(event) => onChange(event.target.value)}
      type={field.type === 'array' ? 'text' : field.type ?? 'text'}
      value={value}
    />
  )
}

function ResumeSectionEditor({
  title,
  description,
  sectionKey,
  resumeId,
  fields,
  initialItems,
  onCreate,
  onUpdate,
  onDelete,
  onDirtyChange,
  onCountChange,
  onError,
}) {
  const [records, setRecords] = useState(initialItems)
  const [drafts, setDrafts] = useState(() =>
    Object.fromEntries(
      initialItems.map((record) => [record.id, fromRecord(record, fields)]),
    ),
  )
  const [newDraft, setNewDraft] = useState(null)
  const [busyKey, setBusyKey] = useState('')
  const [dateError, setDateError] = useState('')

  const hasDraftChanges = useMemo(
    () =>
      Boolean(newDraft) ||
      records.some(
        (record) =>
          JSON.stringify(drafts[record.id]) !==
          JSON.stringify(fromRecord(record, fields)),
      ),
    [drafts, fields, newDraft, records],
  )

  useEffect(() => {
    onDirtyChange(sectionKey, hasDraftChanges)
  }, [hasDraftChanges, onDirtyChange, sectionKey])

  function updateDraft(recordId, fieldName, value) {
    setDrafts((current) => ({
      ...current,
      [recordId]: { ...current[recordId], [fieldName]: value },
    }))
  }

  function updateNewDraft(fieldName, value) {
    setNewDraft((current) => ({ ...current, [fieldName]: value }))
  }

  async function saveRecord(recordId) {
    const draft = drafts[recordId]
    if (!isValidPeriod(draft, fields)) {
      setDateError('End date must be on or after the start date.')
      return
    }
    setDateError('')
    setBusyKey(String(recordId))
    try {
      const saved = await onUpdate(recordId, toApiValues(draft, fields))
      setRecords((current) =>
        current.map((record) => (record.id === recordId ? saved : record)),
      )
      setDrafts((current) => ({
        ...current,
        [recordId]: fromRecord(saved, fields),
      }))
    } catch (error) {
      onError(error)
    } finally {
      setBusyKey('')
    }
  }

  async function createRecord() {
    if (!newDraft) return
    if (!isValidPeriod(newDraft, fields)) {
      setDateError('End date must be on or after the start date.')
      return
    }
    setDateError('')
    setBusyKey('new')
    try {
      const created = await onCreate(toApiValues(newDraft, fields))
      setRecords((current) => {
        const next = [...current, created]
        onCountChange(sectionKey, next.length)
        return next
      })
      setDrafts((current) => ({
        ...current,
        [created.id]: fromRecord(created, fields),
      }))
      setNewDraft(null)
    } catch (error) {
      onError(error)
    } finally {
      setBusyKey('')
    }
  }

  async function deleteRecord(record) {
    if (!window.confirm(`Delete this ${title.toLowerCase()} record?`)) return
    setBusyKey(String(record.id))
    try {
      await onDelete(record.id)
      setRecords((current) => {
        const next = current.filter((item) => item.id !== record.id)
        onCountChange(sectionKey, next.length)
        return next
      })
      setDrafts((current) => {
        const next = { ...current }
        delete next[record.id]
        return next
      })
    } catch (error) {
      onError(error)
    } finally {
      setBusyKey('')
    }
  }

  function renderFields(draft, onChange, keyPrefix, recordId = null) {
    return (
      <div className="row g-3">
        {fields.map((field) => (
          <div
            className={field.type === 'checkbox' ? 'col-12' : field.columnClass ?? 'col-12 col-md-6'}
            key={field.name}
          >
            {field.type === 'checkbox' ? (
              <FieldControl
                field={field}
                id={`${keyPrefix}-${field.name}`}
                onChange={(value) => onChange(field.name, value)}
                value={draft[field.name]}
              />
            ) : (
              <>
                <label className="form-label" htmlFor={`${keyPrefix}-${field.name}`}>
                  {field.label}
                </label>
                <FieldControl
                  field={field}
                  id={`${keyPrefix}-${field.name}`}
                  onChange={(value) => onChange(field.name, value)}
                  value={draft[field.name]}
                />
                {recordId &&
                  assistantSections[sectionKey]?.[field.name]?.map((mode) => (
                    <AIResumeFieldAssistant
                      disabled={Boolean(busyKey)}
                      key={mode}
                      mode={mode}
                      onApply={(value) => onChange(field.name, value)}
                      resumeId={resumeId}
                      sourceText={draft[field.name]}
                      target={{
                        section: sectionKey === 'experience' ? 'experience' : 'project',
                        field_name: field.name,
                        record_id: recordId,
                      }}
                    />
                  ))}
              </>
            )}
          </div>
        ))}
      </div>
    )
  }

  return (
    <section className="resume-editor-panel" aria-labelledby={`${sectionKey}-title`}>
      <div className="resume-editor-panel__heading">
        <div>
          <h3 id={`${sectionKey}-title`}>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {!newDraft && (
          <button
            className="btn btn-outline-primary btn-sm"
            onClick={() => setNewDraft(createDraft(fields))}
            type="button"
          >
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            Add {title}
          </button>
        )}
      </div>

      {dateError && <div className="alert alert-danger py-2">{dateError}</div>}
      {records.length === 0 && !newDraft && (
        <p className="resume-section-empty">No {title.toLowerCase()} added yet.</p>
      )}

      {records.map((record, index) => (
        <article className="resume-record-card" key={record.id}>
          <div className="resume-record-card__heading">
            <h4>{record[fields[0]?.name] || `${title} ${index + 1}`}</h4>
            <button
              aria-label={`Delete ${title} ${index + 1}`}
              className="btn btn-outline-danger btn-sm"
              disabled={Boolean(busyKey)}
              onClick={() => deleteRecord(record)}
              type="button"
            >
              <i className="bi bi-trash" aria-hidden="true" />
            </button>
          </div>
          {renderFields(
            drafts[record.id] ?? fromRecord(record, fields),
            (fieldName, value) => updateDraft(record.id, fieldName, value),
            `${sectionKey}-${record.id}`,
            record.id,
          )}
          <div className="resume-record-card__actions">
            <button
              className="btn btn-primary btn-sm"
              disabled={
                Boolean(busyKey) ||
                JSON.stringify(drafts[record.id]) ===
                  JSON.stringify(fromRecord(record, fields))
              }
              onClick={() => saveRecord(record.id)}
              type="button"
            >
              {busyKey === String(record.id) ? 'Saving…' : 'Save record'}
            </button>
          </div>
        </article>
      ))}

      {newDraft && (
        <article className="resume-record-card resume-record-card--new">
          <h4>New {title.toLowerCase()}</h4>
          {renderFields(
            newDraft,
            updateNewDraft,
            `${sectionKey}-new`,
          )}
          <div className="resume-record-card__actions">
            <button
              className="btn btn-primary btn-sm"
              disabled={Boolean(busyKey)}
              onClick={createRecord}
              type="button"
            >
              {busyKey === 'new' ? 'Adding…' : `Add ${title}`}
            </button>
            <button
              className="btn btn-outline-secondary btn-sm"
              disabled={Boolean(busyKey)}
              onClick={() => setNewDraft(null)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </article>
      )}
    </section>
  )
}

export default ResumeSectionEditor
