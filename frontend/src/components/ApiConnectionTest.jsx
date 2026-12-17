import { useEffect, useState } from 'react'
import { isAxiosError } from 'axios'

import api, {
  BACKEND_NOT_CONNECTED_MESSAGE,
  isApiConfigured,
} from '../services/api.js'

function ApiConnectionTest({ compact = false, configured = isApiConfigured }) {
  const [result, setResult] = useState(() => configured
    ? { status: 'checking', version: null }
    : {
        status: 'not-configured',
        message: BACKEND_NOT_CONNECTED_MESSAGE,
      })

  useEffect(() => {
    if (!configured) return undefined

    const controller = new AbortController()

    api
      .get('/health/', { signal: controller.signal })
      .then(({ data }) => {
        if (data?.status === 'ok' && typeof data.version === 'string') {
          setResult({ status: 'connected', version: data.version })
          return
        }

        setResult({
          status: 'disconnected',
          message: 'The API returned an unexpected response.',
        })
      })
      .catch((error) => {
        if (isAxiosError(error) && error.code === 'ERR_CANCELED') {
          return
        }

        setResult({
          status: 'disconnected',
          message: isAxiosError(error)
            ? 'Unable to reach the API. Confirm the Django server is running.'
            : error.message || 'Unable to reach the API.',
        })
      })

    return () => controller.abort()
  }, [configured])

  const statusText = {
    checking: 'Checking API',
    connected: 'Connected',
    disconnected: 'Disconnected',
    'not-configured': 'Backend not connected yet',
  }[result.status]

  const detail =
    result.status === 'connected'
      ? `API ${result.version}`
      : result.status === 'checking'
        ? 'Waiting for a response'
        : result.status === 'not-configured'
          ? 'The public site is available; sign-in and data features need the backend.'
        : compact
          ? 'API unavailable'
          : result.message

  return (
    <div
      className={`api-health api-health--${result.status}${compact ? ' api-health--compact' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={statusText}
    >
      <span className="api-health__indicator" aria-hidden="true" />
      <span className="api-health__copy">
        <strong>{statusText}</strong>
        <small>{detail}</small>
      </span>
    </div>
  )
}

export default ApiConnectionTest
