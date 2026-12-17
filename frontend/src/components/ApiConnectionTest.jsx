import { useEffect, useState } from 'react'
import { isAxiosError } from 'axios'

import api from '../services/api.js'

function ApiConnectionTest({ compact = false }) {
  const [result, setResult] = useState({ status: 'checking', version: null })

  useEffect(() => {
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
        if (!isAxiosError(error)) {
          throw error
        }

        setResult({
          status: 'disconnected',
          message: 'Unable to reach the API. Confirm the Django server is running.',
        })
      })

    return () => controller.abort()
  }, [])

  const statusText = {
    checking: 'Checking API',
    connected: 'Connected',
    disconnected: 'Disconnected',
  }[result.status]

  const detail =
    result.status === 'connected'
      ? `API ${result.version}`
      : result.status === 'checking'
        ? 'Waiting for a response'
        : compact
          ? 'API unavailable'
          : result.message

  return (
    <div
      className={`api-health api-health--${result.status}${compact ? ' api-health--compact' : ''}`}
      role="status"
      aria-live="polite"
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
