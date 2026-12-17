import axios from 'axios'

import {
  clearAuthTokens,
  dispatchAuthExpired,
  getAccessToken,
  getRefreshToken,
  storeAuthTokens,
} from './authStorage.js'

const baseURL = import.meta.env.VITE_API_BASE_URL?.trim()

export const isApiConfigured = Boolean(baseURL)
export const BACKEND_NOT_CONNECTED_MESSAGE =
  'Backend not connected yet. API features will be available after the backend is deployed.'

const api = axios.create({
  baseURL: baseURL || undefined,
  timeout: 5000,
  headers: {
    Accept: 'application/json',
  },
})

let refreshPromise = null

export function refreshAuthTokens() {
  const refreshToken = getRefreshToken()
  if (!refreshToken) {
    throw new Error('Your session has expired. Please sign in again.')
  }

  if (!refreshPromise) {
    refreshPromise = api
      .post(
        '/auth/refresh/',
        { refresh: refreshToken },
        { skipAuth: true, skipAuthRefresh: true },
      )
      .then(({ data }) => {
        const tokens = data?.success === true ? data.data?.tokens : null
        storeAuthTokens(tokens)
        return tokens
      })
      .catch((refreshError) => {
        clearAuthTokens()
        dispatchAuthExpired()
        throw refreshError
      })
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

api.interceptors.request.use((config) => {
  if (!baseURL) {
    const error = new Error(BACKEND_NOT_CONNECTED_MESSAGE)
    error.code = 'ERR_BACKEND_NOT_CONFIGURED'
    return Promise.reject(error)
  }

  if (!config.skipAuth) {
    const accessToken = getAccessToken()
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`
    }
  }

  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (
      !error.response &&
      error.code !== 'ERR_CANCELED' &&
      error.code !== 'ERR_BACKEND_NOT_CONFIGURED'
    ) {
      error.message =
        'Could not connect to the CareerPilot API. The backend may be unavailable; try again later.'
    }

    const request = error.config
    const authEndpoint = /\/auth\/(login|register|refresh|logout)\//.test(
      request?.url ?? '',
    )

    if (
      error.response?.status !== 401 ||
      !request ||
      request._retry ||
      request.skipAuthRefresh ||
      authEndpoint
    ) {
      return Promise.reject(error)
    }

    if (!getRefreshToken()) {
      if (getAccessToken()) {
        clearAuthTokens()
        dispatchAuthExpired()
      }
      return Promise.reject(error)
    }

    request._retry = true

    try {
      const tokens = await refreshAuthTokens()
      request.headers = request.headers ?? {}
      request.headers.Authorization = `Bearer ${tokens.access}`
      return api(request)
    } catch (refreshError) {
      return Promise.reject(refreshError)
    }
  },
)

export default api
