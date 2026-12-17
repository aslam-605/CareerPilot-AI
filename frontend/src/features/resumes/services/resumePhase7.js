import api from '../../../services/api.js'
import { attachAIModeMetadata } from '../../../services/aiMode.js'

const AI_ASSISTANT_TIMEOUT_MS = 125000

function unwrap(response, name) {
  const payload = response?.data
  if (payload?.success !== true || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new Error(`The Phase 7 service returned an unexpected ${name} response.`)
  }
  return attachAIModeMetadata(payload.data, payload)
}

export async function getJobDescriptionAnalyses() {
  return unwrap(await api.get('/ai/job-descriptions/'), 'analysis')
}

export async function analyzeJobDescription(data) {
  return unwrap(
    await api.post('/ai/job-descriptions/analyze/', data),
    'job analysis',
  )
}

export async function generateTailoringSuggestions(resumeId, analysisId) {
  return unwrap(
    await api.post(
      `/ai/resume/${encodeURIComponent(resumeId)}/tailoring/suggestions/`,
      { analysis_id: analysisId },
      { timeout: AI_ASSISTANT_TIMEOUT_MS },
    ),
    'tailoring suggestions',
  )
}

export async function getTailoringSuggestions(resumeId) {
  return unwrap(
    await api.get(
      `/ai/resume/${encodeURIComponent(resumeId)}/tailoring/suggestions/`,
    ),
    'tailoring suggestions',
  )
}

export async function acceptTailoringSuggestion(suggestionId) {
  return unwrap(
    await api.post(
      `/ai/tailoring/suggestions/${encodeURIComponent(suggestionId)}/accept/`,
    ),
    'accepted suggestion',
  )
}

export async function rejectTailoringSuggestion(suggestionId) {
  return unwrap(
    await api.post(
      `/ai/tailoring/suggestions/${encodeURIComponent(suggestionId)}/reject/`,
    ),
    'rejected suggestion',
  )
}

export async function acceptAllTailoringSuggestions(resumeId, analysisId) {
  return unwrap(
    await api.post(
      `/ai/resume/${encodeURIComponent(resumeId)}/tailoring/accept-all/`,
      { analysis_id: analysisId },
    ),
    'accepted suggestions',
  )
}
