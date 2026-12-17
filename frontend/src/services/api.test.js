import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import api from './api.js'
import {
  AUTH_SESSION_EXPIRED_EVENT,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  storeAuthTokens,
} from './authStorage.js'

function successResponse(config, status, data) {
  return {
    config,
    data,
    headers: {},
    status,
    statusText: status === 401 ? 'Unauthorized' : status === 200 ? 'OK' : 'Created',
  }
}

function unauthorizedResponse(config) {
  const response = successResponse(config, 401, {
    success: false,
    message: 'Authentication credentials were not provided.',
    error: { code: 'not_authenticated' },
  })
  return Promise.reject(
    new AxiosError(
      'Request failed with status code 401',
      AxiosError.ERR_BAD_REQUEST,
      config,
      null,
      response,
    ),
  )
}

describe('API authentication interceptor', () => {
  let originalAdapter

  beforeEach(() => {
    originalAdapter = api.defaults.adapter
    clearAuthTokens()
  })

  afterEach(() => {
    api.defaults.adapter = originalAdapter
    clearAuthTokens()
    vi.unstubAllEnvs()
  })

  it('renders without an API URL and rejects API requests with a clear message', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    vi.resetModules()

    const { default: unconfiguredApi } = await import('./api.js')

    expect(unconfiguredApi.defaults.baseURL).toBeUndefined()
    await expect(unconfiguredApi.get('/health/')).rejects.toMatchObject({
      code: 'ERR_BACKEND_NOT_CONFIGURED',
      message: expect.stringContaining('Backend not connected yet'),
    })

    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('replaces browser network errors with an understandable backend message', async () => {
    api.defaults.adapter = async () => {
      throw new AxiosError('Network Error', AxiosError.ERR_NETWORK)
    }

    await expect(api.get('/health/')).rejects.toMatchObject({
      message: expect.stringContaining('Could not connect to the CareerPilot API'),
    })
  })

  it('restores a browser-reloaded session by refreshing and retrying the user request', async () => {
    window.sessionStorage.setItem('careerpilot.refreshToken', 'before-reload')
    const calls = []

    api.defaults.adapter = async (config) => {
      const authorization = config.headers.get('Authorization')
      calls.push({ url: config.url, authorization })

      if (config.url === '/auth/me/' && authorization !== 'Bearer fresh-access') {
        return unauthorizedResponse(config)
      }
      if (config.url === '/auth/refresh/') {
        expect(authorization).toBeUndefined()
        return successResponse(config, 200, {
          success: true,
          message: 'Token refreshed successfully.',
          data: {
            tokens: { access: 'fresh-access', refresh: 'after-reload' },
          },
        })
      }
      return successResponse(config, 200, {
        success: true,
        message: 'Current user retrieved.',
        data: { user: { email: 'person@example.com' } },
      })
    }

    const response = await api.get('/auth/me/')

    expect(response.data.data.user.email).toBe('person@example.com')
    expect(calls.map(({ url }) => url)).toEqual([
      '/auth/me/',
      '/auth/refresh/',
      '/auth/me/',
    ])
    expect(getAccessToken()).toBe('fresh-access')
    expect(getRefreshToken()).toBe('after-reload')
  })

  it('shares one rotation across concurrent unauthorized API requests', async () => {
    storeAuthTokens({ access: 'expired-access', refresh: 'old-refresh' })
    let refreshCalls = 0

    api.defaults.adapter = async (config) => {
      const authorization = config.headers.get('Authorization')
      if (config.url === '/auth/refresh/') {
        refreshCalls += 1
        await new Promise((resolve) => setTimeout(resolve, 20))
        return successResponse(config, 200, {
          success: true,
          message: 'Token refreshed successfully.',
          data: {
            tokens: { access: 'fresh-access', refresh: 'new-refresh' },
          },
        })
      }
      if (authorization !== 'Bearer fresh-access') {
        return unauthorizedResponse(config)
      }
      return successResponse(config, 200, {
        success: true,
        message: 'Current user retrieved.',
        data: { user: { email: 'person@example.com' } },
      })
    }

    const responses = await Promise.all([
      api.get('/auth/me/'),
      api.get('/auth/me/'),
    ])

    expect(responses).toHaveLength(2)
    expect(refreshCalls).toBe(1)
  })

  it('clears the session and signals expiry when refresh is rejected', async () => {
    window.sessionStorage.setItem('careerpilot.refreshToken', 'expired-refresh')
    const expired = vi.fn()
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expired)

    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh/') {
        const response = successResponse(config, 401, {
          success: false,
          message: 'Refresh token is invalid or expired.',
          error: { code: 'invalid_refresh_token' },
        })
        return Promise.reject(
          new AxiosError(
            'Request failed with status code 401',
            AxiosError.ERR_BAD_REQUEST,
            config,
            null,
            response,
          ),
        )
      }
      return unauthorizedResponse(config)
    }

    await expect(api.get('/auth/me/')).rejects.toBeInstanceOf(AxiosError)
    expect(getRefreshToken()).toBeNull()
    expect(expired).toHaveBeenCalledOnce()
    window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expired)
  })
})
