import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from './AuthContext.jsx'
import { useAuth } from './useAuth.js'
import { AUTH_SESSION_EXPIRED_EVENT } from '../services/authStorage.js'

const authService = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
}))

vi.mock('../services/auth.js', () => authService)

function SessionStatus() {
  const { isAuthenticated, isLoading, user } = useAuth()
  if (isLoading) {
    return <p>Loading session</p>
  }
  return <p>{isAuthenticated ? user.email : 'Signed out'}</p>
}

function renderProvider(initialPath = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRouteForTest />}>
            <Route path="/dashboard" element={<SessionStatus />} />
          </Route>
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

function ProtectedRouteForTest() {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) {
    return <p>Loading session</p>
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }
  return <Outlet />
}

afterEach(() => {
  cleanup()
})

describe('authentication context session restoration', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    vi.clearAllMocks()
    authService.getCurrentUser.mockResolvedValue({ email: 'person@example.com' })
  })

  it('restores a user on app reload when a refresh token is present', async () => {
    window.sessionStorage.setItem('careerpilot.refreshToken', 'refresh-token')
    renderProvider()

    expect(await screen.findByText('person@example.com')).toBeTruthy()
    expect(authService.getCurrentUser).toHaveBeenCalledOnce()
    expect(window.sessionStorage.getItem('careerpilot.refreshToken')).toBe(
      'refresh-token',
    )
  })

  it('does not request protected user data when no refresh token is stored', async () => {
    renderProvider()

    expect(await screen.findByText('Login page')).toBeTruthy()
    expect(authService.getCurrentUser).not.toHaveBeenCalled()
  })

  it('returns to login when the API signals an expired session', async () => {
    window.sessionStorage.setItem('careerpilot.refreshToken', 'refresh-token')
    renderProvider()
    expect(await screen.findByText('person@example.com')).toBeTruthy()

    window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT))

    await waitFor(() => {
      expect(screen.getByText('Login page')).toBeTruthy()
    })
    expect(window.sessionStorage.getItem('careerpilot.refreshToken')).toBeNull()
  })
})
