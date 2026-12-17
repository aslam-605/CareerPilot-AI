const REFRESH_TOKEN_KEY = 'careerpilot.refreshToken'
export const AUTH_SESSION_EXPIRED_EVENT = 'careerpilot:auth-expired'

let accessToken = null

export function getAccessToken() {
  return accessToken
}

export function getRefreshToken() {
  if (typeof window === 'undefined') {
    return null
  }

  return window.sessionStorage.getItem(REFRESH_TOKEN_KEY)
}

export function storeAuthTokens(tokens) {
  if (
    typeof tokens?.access !== 'string' ||
    typeof tokens?.refresh !== 'string' ||
    !tokens.access ||
    !tokens.refresh
  ) {
    throw new Error('The authentication service returned an invalid token response.')
  }

  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh)
  }
  accessToken = tokens.access
}

export function clearAuthTokens() {
  accessToken = null
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY)
  }
}

export function dispatchAuthExpired() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))
  }
}
