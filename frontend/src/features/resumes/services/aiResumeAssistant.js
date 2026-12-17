import api from '../../../services/api.js'
import { attachAIModeMetadata } from '../../../services/aiMode.js'

const ASSISTANT_TIMEOUT_MS = 125000

const featurePaths = {
  'generate-summary': 'generate-summary',
  'improve-summary': 'improve-summary',
  'rewrite-bullets': 'rewrite-bullets',
  'improve-grammar': 'improve-grammar',
  'generate-project-description': 'generate-project-description',
  'suggest-skills': 'suggest-skills',
  'review-resume': 'review',
}

function invalidResponse(message) {
  const error = new Error(message)
  error.code = 'INVALID_RESPONSE'
  return error
}

function assertString(value) {
  return typeof value === 'string'
}

function assertStringList(value) {
  return Array.isArray(value) && value.every(assertString)
}

function assertOutput(feature, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw invalidResponse('The AI assistant returned an invalid response.')
  }
  const expectedKeys = {
    'generate-summary': ['summary', 'short_summary', 'detailed_summary', 'needs_more_information'],
    'improve-summary': ['suggested_text', 'rationale', 'needs_more_information'],
    'rewrite-bullets': ['alternatives', 'needs_more_information'],
    'improve-grammar': ['suggested_text', 'rationale', 'needs_more_information'],
    'generate-project-description': ['suggested_text', 'rationale', 'needs_more_information'],
    'suggest-skills': ['existing_skills', 'suggestions'],
    'review-resume': ['findings', 'needs_more_information'],
  }[feature]
  if (
    !expectedKeys ||
    Object.keys(data).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(data, key))
  ) {
    throw invalidResponse('The AI assistant returned an unexpected response shape.')
  }
  if (feature === 'generate-summary') {
    if (
      !assertString(data.summary) ||
      !assertString(data.short_summary) ||
      !assertString(data.detailed_summary) ||
      !assertStringList(data.needs_more_information)
    ) {
      throw invalidResponse('The AI assistant returned an invalid summary.')
    }
  } else if (feature === 'rewrite-bullets') {
    if (!Array.isArray(data.alternatives) || !data.alternatives.every(assertString)) {
      throw invalidResponse('The AI assistant returned invalid bullet alternatives.')
    }
  } else if (feature === 'suggest-skills') {
    if (
      !assertStringList(data.existing_skills) ||
      !Array.isArray(data.suggestions) ||
      !data.suggestions.every(
        (item) =>
          item &&
          assertString(item.skill_name) &&
          assertString(item.category) &&
          assertString(item.reason) &&
          assertString(item.supporting_context),
      )
    ) {
      throw invalidResponse('The AI assistant returned invalid skill suggestions.')
    }
  } else if (feature === 'review-resume') {
    if (
      !Array.isArray(data.findings) ||
      !data.findings.every(
        (item) =>
          item &&
          assertString(item.section) &&
          assertString(item.field_name) &&
          (item.record_id === null || Number.isInteger(item.record_id)) &&
          assertString(item.priority) &&
          assertString(item.issue) &&
          assertString(item.original_text) &&
          assertString(item.suggestion) &&
          assertString(item.rationale),
      ) ||
      !assertStringList(data.needs_more_information)
    ) {
      throw invalidResponse('The AI assistant returned invalid review findings.')
    }
  } else if (
    !assertString(data.suggested_text) ||
    !assertString(data.rationale) ||
    !assertStringList(data.needs_more_information)
  ) {
    throw invalidResponse('The AI assistant returned an invalid suggestion.')
  }
  return data
}

export async function requestResumeAI(resumeId, feature, request = {}) {
  const path = featurePaths[feature]
  if (!path) {
    throw new Error('Unknown resume AI feature.')
  }
  const response = await api.post(
    `/ai/resume/${path}/`,
    { ...request, resume_id: Number(resumeId) },
    { timeout: ASSISTANT_TIMEOUT_MS },
  )
  const payload = response?.data
  if (
    payload?.success !== true ||
    !Object.prototype.hasOwnProperty.call(payload, 'data')
  ) {
    throw invalidResponse('The AI assistant returned an unexpected response.')
  }
  return attachAIModeMetadata(assertOutput(feature, payload.data), payload)
}

export async function getAIProviderHealth() {
  const response = await api.get('/ai/health/')
  const payload = response?.data
  const data = payload?.data
  if (
    payload?.success !== true ||
    !data ||
    typeof data.configured !== 'boolean' ||
    typeof data.status !== 'string' ||
    typeof data.provider !== 'string'
  ) {
    throw invalidResponse('The AI provider status response was invalid.')
  }
  return attachAIModeMetadata(data, payload)
}

export function getResumeAssistantErrorMessage(error) {
  const response = error?.response
  if (response?.data?.message) return response.data.message
  if (error?.code === 'INVALID_RESPONSE') {
    return 'The AI assistant returned an invalid response. Please try again.'
  }
  if (response?.status === 401) {
    return 'Your session has expired. Sign in again to continue.'
  }
  if (response?.status === 429) {
    return 'AI assistance is temporarily rate-limited. Please try again later.'
  }
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return 'The AI request took too long. Please try again.'
  }
  if (!response) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  return 'The AI suggestion could not be generated. Please try again.'
}
