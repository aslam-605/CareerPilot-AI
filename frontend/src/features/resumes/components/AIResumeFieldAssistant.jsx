import { useState } from 'react'

import {
  getResumeAssistantErrorMessage,
  requestResumeAI,
} from '../services/aiResumeAssistant.js'
import { isDemoAIResponse } from '../../../services/aiMode.js'

const modeLabels = {
  'generate-summary': 'Generate with AI',
  'improve-summary': 'Improve summary',
  'rewrite-bullets': 'Improve bullet points',
  'improve-grammar': 'Correct grammar',
  'generate-project-description': 'Generate project description',
}

function choicesFor(mode, result) {
  if (mode === 'generate-summary') {
    return [
      { label: 'Professional summary', text: result.summary },
      { label: 'Short summary', text: result.short_summary },
      { label: 'Detailed summary', text: result.detailed_summary },
    ]
  }
  if (mode === 'rewrite-bullets') {
    return result.alternatives.map((text, index) => ({
      label: `Alternative ${index + 1}`,
      text,
    }))
  }
  return [{ label: 'Suggested wording', text: result.suggested_text }]
}

function AIResumeFieldAssistant({
  resumeId,
  mode,
  target,
  sourceText,
  onApply,
  disabled = false,
}) {
  const [loading, setLoading] = useState(false)
  const [suggestion, setSuggestion] = useState(null)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState(false)
  const [generationSource, setGenerationSource] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [editedText, setEditedText] = useState('')
  const [functionality, setFunctionality] = useState('')
  const options = suggestion ? choicesFor(mode, suggestion) : []
  const demoResponse = isDemoAIResponse(suggestion)
  const suggestionIsStale =
    Boolean(suggestion) && !applied && generationSource !== sourceText
  const fieldKey = `${mode}-${target.record_id ?? 'summary'}`

  async function generateSuggestion() {
    if (loading || disabled) return
    setLoading(true)
    setError('')
    setApplied(false)
    setGenerationSource(sourceText)
    try {
      const request =
        mode === 'generate-summary'
          ? {}
          : mode === 'generate-project-description'
            ? { record_id: target.record_id, functionality }
            : mode === 'improve-summary' || mode === 'improve-grammar'
              ? { source_text: sourceText }
              : { ...target, source_text: sourceText }
      const result = await requestResumeAI(resumeId, mode, request)
      const nextOptions = choicesFor(mode, result)
      setSuggestion(result)
      setSelectedIndex(0)
      setEditedText(nextOptions[0]?.text ?? '')
    } catch (requestError) {
      setError(getResumeAssistantErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  function applySuggestion() {
    if (
      !suggestion ||
      demoResponse ||
      applied ||
      suggestionIsStale ||
      !editedText.trim()
    ) return
    onApply(editedText)
    setApplied(true)
  }

  function rejectSuggestion() {
    setSuggestion(null)
    setEditedText('')
    setError('')
  }

  return (
    <div className="mt-3">
      <p className="small text-muted mb-2">
        The active server mode handles requests. Review all suggestions; only your explicit
        approval can add wording to the resume draft.
      </p>
      <button
        className="btn btn-outline-primary btn-sm"
        disabled={disabled || loading}
        onClick={generateSuggestion}
        type="button"
      >
        {loading ? (
          <>
            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />
            Generating…
          </>
        ) : (
          <>
            <i className="bi bi-stars me-1" aria-hidden="true" />
            {suggestion ? 'Regenerate' : modeLabels[mode]}
          </>
        )}
      </button>

      {mode === 'generate-project-description' && (
        <div className="mt-2">
          <label className="form-label small" htmlFor={`ai-project-functionality-${target.record_id}`}>
            Optional factual project details
          </label>
          <textarea
            className="form-control form-control-sm"
            disabled={loading}
            id={`ai-project-functionality-${target.record_id}`}
            maxLength={3000}
            onChange={(event) => setFunctionality(event.target.value)}
            placeholder="Describe what the project actually does or your contribution."
            rows={2}
            value={functionality}
          />
        </div>
      )}
      {loading && (
        <span className="visually-hidden" role="status">
          Generating a suggestion
        </span>
      )}
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}

      {suggestion && (
        <div className="border rounded p-3 mt-3" aria-label="AI suggestion review">
          <h4 className="h6">Review suggestion</h4>
          {demoResponse && (
            <div className="alert alert-warning py-2" role="note">
              <strong>Demo sample.</strong> This fictional example is not based on your resume
              and cannot be applied or saved.
            </div>
          )}
          <dl className="mb-2">
            <dt className="small">Current text</dt>
            <dd className="text-break">
              {demoResponse
                ? 'Your resume text was not used.'
                : sourceText || 'No existing text'}
            </dd>
          </dl>
          {options.length > 1 && (
            <label className="form-label small" htmlFor={`ai-option-${fieldKey}`}>
              Choose a suggestion
              <select
                className="form-select form-select-sm"
                id={`ai-option-${fieldKey}`}
                onChange={(event) => {
                  const index = Number(event.target.value)
                  setSelectedIndex(index)
                  setEditedText(options[index]?.text ?? '')
                  setApplied(false)
                }}
                value={selectedIndex}
              >
                {options.map((option, index) => (
                  <option key={option.label} value={index}>{option.label}</option>
                ))}
              </select>
            </label>
          )}
          <label className="form-label small" htmlFor={`ai-edit-${fieldKey}`}>
            Edit suggestion before applying
          </label>
          <textarea
            className="form-control"
            disabled={loading || applied || demoResponse}
            id={`ai-edit-${fieldKey}`}
            maxLength={5000}
            onChange={(event) => setEditedText(event.target.value)}
            rows={4}
            value={editedText}
          />
          <p className="small mt-2 mb-3">
            {suggestion.rationale ??
              suggestion.needs_more_information?.join(' ') ??
              'Review this suggestion against your actual experience.'}
          </p>
          {suggestion.needs_more_information?.length > 0 && (
            <div className="alert alert-warning py-2" role="note">
              <strong>More details may be needed:</strong>{' '}
              {suggestion.needs_more_information.join(' ')}
            </div>
          )}
          {suggestionIsStale && (
            <p className="alert alert-warning py-2" role="alert">
              This field changed after generation. Generate a new suggestion before applying it.
            </p>
          )}
          {demoResponse ? (
            <button
              className="btn btn-outline-secondary btn-sm"
              onClick={rejectSuggestion}
              type="button"
            >
              Dismiss sample
            </button>
          ) : applied ? (
            <p className="text-success mb-0" role="status">
              Added to the editor draft. Save the field to persist it.
            </p>
          ) : (
            <div className="d-flex flex-wrap gap-2">
              <button
                className="btn btn-primary btn-sm"
                disabled={loading || suggestionIsStale || !editedText.trim()}
                onClick={applySuggestion}
                type="button"
              >
                Accept into editor draft
              </button>
              <button
                className="btn btn-outline-secondary btn-sm"
                disabled={loading}
                onClick={rejectSuggestion}
                type="button"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default AIResumeFieldAssistant
