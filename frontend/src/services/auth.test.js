import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  refreshAuthTokens: vi.fn(),
}))

vi.mock('./api.js', () => ({
  default: apiMocks,
  refreshAuthTokens: apiMocks.refreshAuthTokens,
}))

import {
  getCurrentUser,
  login,
  logout,
  refreshSession,
  register,
} from './auth.js'
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  storeAuthTokens,
} from './authStorage.js'

const user = {
  id: 21,
  email: 'person@example.com',
  first_name: '',
  last_name: '',
  date_joined: '2026-12-10T00:00:00Z',
}
const tokens = { access: 'access-token-value', refresh: 'refresh-token-value' }

describe('authentication API service', () => {
  beforeEach(() => {
    clearAuthTokens()
    vi.clearAllMocks()
  })

  it('stores only the refresh token in session storage after confirmed login', async () => {
    apiMocks.post.mockResolvedValue({
      data: {
        success: true,
        message: 'Login successful.',
        data: { user, tokens },
      },
    })

    await expect(login({ email: user.email, password: 'private-test-input' }))
      .resolves.toEqual(user)

    expect(getAccessToken()).toBe(tokens.access)
    expect(getRefreshToken()).toBe(tokens.refresh)
    expect(window.sessionStorage.getItem('careerpilot.refreshToken')).not.toContain(
      tokens.access,
    )
  })

  it('submits registration to the backend and stores returned tokens', async () => {
    apiMocks.post.mockResolvedValue({
      data: {
        success: true,
        message: 'Account created successfully.',
        data: { user, tokens },
      },
    })

    await expect(
      register({ email: user.email, password: 'private-test-input' }),
    ).resolves.toEqual(user)
    expect(apiMocks.post).toHaveBeenCalledWith(
      '/auth/register/',
      { email: user.email, password: 'private-test-input' },
      { skipAuth: true, skipAuthRefresh: true },
    )
    expect(getRefreshToken()).toBe(tokens.refresh)
  })

  it('retrieves the current user from the protected API response', async () => {
    apiMocks.get.mockResolvedValue({
      data: { success: true, message: 'Current user retrieved.', data: { user } },
    })

    await expect(getCurrentUser()).resolves.toEqual(user)
    expect(apiMocks.get).toHaveBeenCalledWith('/auth/me/')
  })

  it('uses refreshed tokens before logging out and clears local state', async () => {
    const rotatedTokens = {
      access: 'rotated-access-token',
      refresh: 'rotated-refresh-token',
    }
    storeAuthTokens(tokens)
    apiMocks.refreshAuthTokens.mockImplementation(async () => {
      storeAuthTokens(rotatedTokens)
      return rotatedTokens
    })
    apiMocks.post.mockResolvedValue({
      data: { success: true, message: 'Logout successful.', data: {} },
    })

    await logout()

    expect(apiMocks.post).toHaveBeenCalledWith('/auth/logout/', {
      refresh: rotatedTokens.refresh,
    })
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })

  it('clears local tokens if the server cannot confirm logout', async () => {
    storeAuthTokens(tokens)
    apiMocks.refreshAuthTokens.mockResolvedValue(tokens)
    apiMocks.post.mockRejectedValue(new Error('Network unavailable'))

    await expect(logout()).rejects.toThrow('Network unavailable')
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })

  it('delegates refresh to the centralized token rotation flow', async () => {
    apiMocks.refreshAuthTokens.mockResolvedValue(tokens)

    await expect(refreshSession()).resolves.toEqual(tokens)
    expect(apiMocks.refreshAuthTokens).toHaveBeenCalledOnce()
  })
})
