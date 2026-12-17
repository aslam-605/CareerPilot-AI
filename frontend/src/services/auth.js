import api, { refreshAuthTokens } from './api.js'
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  storeAuthTokens,
} from './authStorage.js'

const publicRequest = { skipAuth: true, skipAuthRefresh: true }

function readSuccessfulPayload(response) {
  if (response.data?.success !== true || !response.data.data) {
    throw new Error('The authentication service returned an unexpected response.')
  }

  return response.data.data
}

function readUserAndTokens(response) {
  const { user, tokens } = readSuccessfulPayload(response)
  if (!user || !tokens) {
    throw new Error('The authentication service returned an incomplete response.')
  }

  storeAuthTokens(tokens)
  return user
}

export async function register(credentials) {
  const response = await api.post('/auth/register/', credentials, publicRequest)
  return readUserAndTokens(response)
}

export async function login(credentials) {
  const response = await api.post('/auth/login/', credentials, publicRequest)
  return readUserAndTokens(response)
}

export async function getCurrentUser() {
  const response = await api.get('/auth/me/')
  return readSuccessfulPayload(response).user
}

export async function refreshSession() {
  return refreshAuthTokens()
}

export async function logout() {
  try {
    await refreshSession()
    const refresh = getRefreshToken()
    const access = getAccessToken()
    if (!refresh || !access) {
      throw new Error('The server could not confirm sign-out.')
    }

    const response = await api.post('/auth/logout/', { refresh })
    readSuccessfulPayload(response)
  } finally {
    clearAuthTokens()
  }
}
