import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ProtectedRoute from '../components/ProtectedRoute.jsx'
import { useAuth } from '../context/useAuth.js'
import AuthPage from './AuthPage.jsx'

vi.mock('../context/useAuth.js', () => ({ useAuth: vi.fn() }))

const mockedUseAuth = vi.mocked(useAuth)

afterEach(() => {
  cleanup()
})

function renderAuthRoutes(initialPath = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/dashboard" element={<main>Private dashboard</main>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/protected" element={<main>Protected content</main>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('authentication pages', () => {
  let auth

  beforeEach(() => {
    auth = {
      user: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    }
    mockedUseAuth.mockReturnValue(auth)
  })

  it('submits login and navigates only after the API confirms success', async () => {
    let resolveLogin
    auth.login.mockReturnValue(
      new Promise((resolve) => {
        resolveLogin = resolve
      }),
    )
    renderAuthRoutes()

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'person@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'Secure-Passphrase-23!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.queryByText('Private dashboard')).toBeNull()
    expect(auth.login).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'Secure-Passphrase-23!',
    })

    resolveLogin({ email: 'person@example.com' })
    expect(await screen.findByText('Private dashboard')).toBeTruthy()
  })

  it('shows the backend invalid-credentials message without navigating', async () => {
    auth.login.mockRejectedValue({
      response: {
        data: {
          success: false,
          message: 'Email or password is incorrect.',
          error: { code: 'invalid_credentials' },
        },
      },
    })
    renderAuthRoutes()

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'person@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'incorrect' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Email or password is incorrect.',
    )
    expect(screen.queryByText('Private dashboard')).toBeNull()
  })

  it('registers an account after the API confirms success', async () => {
    auth.register.mockResolvedValue({ email: 'new@example.com' })
    renderAuthRoutes('/register')

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'new@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'Secure-Passphrase-23!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Private dashboard')).toBeTruthy()
    expect(auth.register).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'Secure-Passphrase-23!',
    })
  })

  it('shows duplicate-email validation returned by the API', async () => {
    auth.register.mockRejectedValue({
      response: {
        data: {
          success: false,
          message: 'Request validation failed.',
          error: {
            code: 'validation_error',
            details: { email: ['A user with this email already exists.'] },
          },
        },
      },
    })
    renderAuthRoutes('/register')

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'taken@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'Secure-Passphrase-23!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'A user with this email already exists.',
    )
    expect(screen.queryByText('Private dashboard')).toBeNull()
  })

  it('redirects unauthenticated users away from protected routes', async () => {
    renderAuthRoutes('/protected')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to your account' }))
        .toBeTruthy()
    })
    expect(screen.queryByText('Protected content')).toBeNull()
  })

  it('renders protected content after authentication', () => {
    auth.isAuthenticated = true
    renderAuthRoutes('/protected')

    expect(screen.getByText('Protected content')).toBeTruthy()
  })
})
