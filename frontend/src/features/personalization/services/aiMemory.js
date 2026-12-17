import api from '../../../services/api.js'
import { attachAIModeMetadata } from '../../../services/aiMode.js'

const MEMORY_PATH = '/ai-memory/'

function unwrap(response, resourceName) {
  const payload = response?.data
  if (
    payload?.success !== true ||
    !Object.prototype.hasOwnProperty.call(payload, 'data')
  ) {
    throw new Error(`The AI memory service returned an unexpected ${resourceName} response.`)
  }
  return attachAIModeMetadata(payload.data, payload)
}

function assertObject(value, resourceName) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`The AI memory service returned invalid ${resourceName}.`)
  }
  return value
}

function assertArray(value, resourceName) {
  if (!Array.isArray(value)) {
    throw new Error(`The AI memory service returned an invalid ${resourceName} list.`)
  }
  return value
}

export async function getAIProfileContext() {
  const context = assertObject(
    unwrap(await api.get(MEMORY_PATH), 'profile context'),
    'profile context',
  )
  if (
    !context.metadata ||
    typeof context.metadata !== 'object' ||
    !context.sections ||
    typeof context.sections !== 'object'
  ) {
    throw new Error('The AI memory service returned an incomplete profile context.')
  }
  return context
}

export async function getMemoryHistory() {
  return assertArray(
    unwrap(await api.get(`${MEMORY_PATH}history/`), 'change history'),
    'change history',
  )
}

export async function getPendingSuggestions() {
  return assertArray(
    unwrap(await api.get(`${MEMORY_PATH}suggestions/`), 'suggestions'),
    'suggestions',
  )
}

export async function getMemoryStatus() {
  const status = assertObject(
    unwrap(await api.get(`${MEMORY_PATH}status/`), 'sync status'),
    'sync status',
  )
  if (
    typeof status.sync_status !== 'string' ||
    typeof status.needs_refresh !== 'boolean'
  ) {
    throw new Error('The AI memory service returned an incomplete sync status.')
  }
  return status
}

export async function synchronizeMemory() {
  const status = assertObject(
    unwrap(await api.post(`${MEMORY_PATH}sync/`), 'synchronization'),
    'synchronization',
  )
  if (
    status.sync_status !== 'synced' ||
    status.needs_refresh !== false
  ) {
    throw new Error('The server has not confirmed that AI memory is synchronized.')
  }
  return status
}

async function submitSuggestionAction(suggestionId, action) {
  const result = unwrap(
    await api.post(`${MEMORY_PATH}suggestions/${suggestionId}/${action}/`),
    `suggestion ${action}`,
  )
  return assertObject(result, `suggestion ${action}`)
}

export function acceptSuggestion(suggestionId) {
  return submitSuggestionAction(suggestionId, 'accept')
}

export function rejectSuggestion(suggestionId) {
  return submitSuggestionAction(suggestionId, 'reject')
}

function flattenErrorDetails(details) {
  if (typeof details === 'string') return details
  if (Array.isArray(details)) return details.map(flattenErrorDetails).join(' ')
  if (details && typeof details === 'object') {
    return Object.values(details).map(flattenErrorDetails).filter(Boolean).join(' ')
  }
  return ''
}

export function getMemoryErrorMessage(error) {
  const payload = error?.response?.data
  if (error?.response?.status === 401) {
    return 'Your session has expired. Sign in again to continue.'
  }
  if (payload?.message) {
    const details = flattenErrorDetails(payload.error?.details)
    return details ? `${payload.message} ${details}` : payload.message
  }
  if (error?.code === 'ERR_BACKEND_NOT_CONFIGURED') {
    return error.message
  }
  if (!error?.response) {
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      return 'The server took too long to respond. Please try again.'
    }
    return 'Could not reach the server. Check your connection and try again.'
  }
  if (error.response.status === 401) {
    return 'Your session has expired. Sign in again to continue.'
  }
  return 'The request could not be completed. Please try again.'
}
